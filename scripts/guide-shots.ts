// The guides' pictures (docs/guides/): the game itself, one craft a run, its shot list in scripts/guides/shots-<id>.ts. A headless Chrome
// on this tree (tests/e2e/lib/app.ts, the lab's lock), the interface in French, 1920 × 1080; each picture a PNG
// (remote-results/guides-brut/<id>/), then, by --import, the one to look at (remote-results/guides/<id>/, cut as asked) and the page's
// AVIF (docs/guides/img/<id>/). On the mini: bun scripts/remote.ts run --headless --detach --name guides-<id> -- bun scripts/guide-shots.ts <id>
//
//   bun scripts/guide-shots.ts f35                 its whole list, one page
//   bun scripts/guide-shots.ts f35 --only hud,hub  those (each names what it needs: « avant »)
//   bun scripts/guide-shots.ts f35 --max 540       no new shot after that many seconds (the default); « RESTE : … » says which are left
//   bun scripts/guide-shots.ts f35 --import <dir>  the pictures of a run (…/artifacts/remote-results/guides-brut/f35) made the page's
//
// Not a test: it proves nothing. A shot that fails says so and the list goes on — read the summary, look at every picture.
import { mkdirSync } from "node:fs";
import { hostname } from "node:os";
import { App, stopServer } from "../tests/e2e/lib/app";

export interface Shot {
  name: string;
  /** puts the scene there, opens what is to be shown; what it leaves open is closed by `apres` */
  do: (t: Tour) => Promise<void>;
  apres?: (t: Tour) => Promise<void>;
  /** the interface hidden (an outside view, a cockpit's plate) */
  nu?: boolean;
  /** a shot run before it when it is asked alone (the placing) */
  avant?: string;
  /** a part of the page kept [px of 1920 × 1080] */
  coupe?: { x: number; y: number; w: number; h: number };
  /** not waited for the shaders: an open panel, a moving state (default false) */
  vite?: boolean;
}
export interface ShotList {
  /** the scene in the page's link (default game:artemis) */
  hash?: string;
  /** once, after the boot: the craft chosen, the settings */
  debut: (t: Tour) => Promise<void>;
  shots: Shot[];
}

const TAB = { code: "Tab", key: "Tab", windowsVirtualKeyCode: 9 };
const pause = (ms: number) => Bun.sleep(ms);
/** everything over the image hidden: at each level, the elements beside the one that holds the main canvas (as the game draws them, a
 *  class of ours: its own shown and hidden states untouched) */
const HIDE = `(() => { const main = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  if (!document.querySelector("#guide-nu")) document.head.append(Object.assign(document.createElement("style"), { id: "guide-nu", textContent: ".guide-nu { visibility: hidden !important } .guide-nu * { visibility: hidden !important }" }));
  for (let n = main; n && n !== document.body; n = n.parentElement) for (const e of n.parentElement.children) if (e !== n) e.classList.add("guide-nu");
  document.body.classList.add("hide-ui"); return 1; })()`;
const SHOW = `(() => { document.querySelectorAll(".guide-nu").forEach((e) => e.classList.remove("guide-nu")); document.body.classList.remove("hide-ui"); return 1; })()`;
/** the loading's small lights and notes, never wanted in a picture (the sources' credits stay) */
const QUIET = `(document.head.append(Object.assign(document.createElement("style"), { textContent: ".net-light, .compile-light, .data-meter, .compile-meter, .fps-meter { display: none !important }" })), 1)`;

/** What a shot list drives the page with. */
export class Tour {
  constructor(
    readonly app: App,
    readonly id: string,
  ) {}
  js<T = unknown>(code: string) {
    return this.app.js<T>(code);
  }
  /** settings, all at once */
  set(o: Record<string, unknown>) {
    return this.js(`(Object.assign(__bh.settings, ${JSON.stringify(o)}), __bh.refresh(), 1)`);
  }
  /** the craft changed, and waited for */
  async craft(id: string) {
    await this.js(
      `(__bh.freeze(false), window.__guideGel = false, __bh.settings.animate = true, __bh.settings.vessel = ${JSON.stringify(id)}, __bh.refresh(), 1)`,
    );
    await this.app.waitFor(`(__bh.touch(), __bh.fleet.active === ${JSON.stringify(id)})`, 60_000);
    await pause(400);
  }
  /** n steps of 1/30 s, by hand */
  step(n = 30) {
    return this.js(`(() => { for (let i = 0; i < ${n}; i++) __bh.step(1 / 30); return 1; })()`);
  }
  /** the camera brought to its place: its blend ended — frozen, a second and a half of steps; else the same time gone */
  async settle() {
    for (let i = 0; i < 5; i++) {
      await this.js(`(async () => { if (__bh.renderer && window.__guideGel) for (let k = 0; k < 9; k++) __bh.step(1 / 30); __bh.touch();
        for (let k = 0; k < 3; k++) await new Promise((q) => requestAnimationFrame(q)); return 1; })()`);
      await pause(300);
    }
  }
  freeze(on = true) {
    return this.js(`(__bh.freeze(${on}), window.__guideGel = ${on}, 1)`);
  }
  wait(ms: number) {
    return pause(ms);
  }
  /** the ground's tiles, the scenery and the kernels in, at most `ms` (its own frames asked: works frozen) */
  async ready(ms = 60_000) {
    const took = await this.js<number>(`(async () => { const r = __bh.renderer, frame = () => new Promise((q) => requestAnimationFrame(q));
      const t0 = performance.now(); let calm = 0;
      while (performance.now() - t0 < ${ms}) { const sc = r.earthScenery?.stats?.();
        const ok = r.earthTiles.pending === 0 && r.compilingNow.length === 0 && !!r.variantReady && !(sc && (sc.pending || sc.status === "loading"));
        calm = ok ? calm || performance.now() : 0; if (calm && performance.now() - calm > 2000) break; __bh.touch(); await frame(); }
      return Math.round((performance.now() - t0) / 1000); })()`);
    console.log(`    prêt en ${took} s`);
  }
  /** a view of the camera's list (cockpit, chase, around…), its look reset */
  async mount(m: string) {
    await this.js(`(__bh.settings.shipMount = ${JSON.stringify(m)}, __bh.refresh(), __bh.camera.viewReset?.(), 1)`);
    await this.settle();
  }
  /** the outside view about the craft: yaw 0 behind, 180 before it; pitch over it; distance [m]; the lens [°] */
  async around(yaw: number, pitch: number, dist: number, fov = 40) {
    await this.mount("around");
    await this.js(
      `(__bh.settings.fov = ${fov}, Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }), __bh.refresh(), 1)`,
    );
    await this.settle();
  }
  /** the seat's look [° from the nose: right, up], the lens [°] */
  async look(yaw: number, pitch: number, fov = 60) {
    await this.js(
      `(Object.assign(__bh.settings, { shipMount: "cockpit", shipLookYaw: ${yaw}, shipLookPitch: ${pitch} }), __bh.camera.setLook(${yaw}, ${pitch}), __bh.camera.setFov(${fov}), __bh.touch(), 1)`,
    );
    await this.settle();
  }
  /** the radial wheel by the real Tab key, the path of sectors clicked; left open on the last */
  async wheel(...path: string[]) {
    const labels = `[...document.querySelectorAll("[data-testid=wheel] .rw-label b")].map((b) => b.textContent)`;
    const { cdp } = this.app;
    const [W, H] = await this.js<[number, number]>("[innerWidth, innerHeight]");
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: W / 2, y: H / 2 });
    await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...TAB });
    await this.app.waitFor(`document.querySelectorAll("[data-testid=wheel] .rw-sector").length > 0`, 10_000);
    console.log(`    roue : ${(await this.js<string[]>(labels)).join(" | ")}`);
    for (const p of path) {
      const l = await this.js<string[]>(labels);
      const i = l.findIndex((x) => x === p || x.startsWith(p));
      if (i < 0) throw new Error(`pas de « ${p} » dans la roue : ${l.join(" | ")}`);
      const a = (i / l.length) * 2 * Math.PI;
      const at = { x: W / 2 + 150 * Math.sin(a), y: H / 2 - 150 * Math.cos(a) };
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
      await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...at, button: "left", clickCount: 1 });
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at, button: "left", clickCount: 1 });
      await pause(300);
      console.log(`    roue › ${p} : ${(await this.js<string[]>(labels)).join(" | ")}`);
    }
  }
  /** the wheel let go of, everything open closed */
  async close() {
    // (the pointer back to the middle first: Tab let go of over a sector does it)
    const [W, H] = await this.js<[number, number]>("[innerWidth, innerHeight]");
    await this.app.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: W / 2, y: H / 2 });
    await pause(80);
    await this.app.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...TAB });
    for (let i = 0; i < 4; i++) {
      if (!(await this.js<boolean>(`!!document.querySelector("[data-testid=wheel], .k-modal")`))) break;
      await this.app.press("Escape");
      await pause(250);
    }
  }
  /** where an element is on the picture, in % of 1920 × 1080: its centre — a plate's point (<p-t at="x,y">) */
  async at(selector: string): Promise<string | null> {
    return this.js(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect();
      return r && r.width ? ((r.left + r.width / 2) / innerWidth * 100).toFixed(1) + "," + ((r.top + r.height / 2) / innerHeight * 100).toFixed(1) : null; })()`);
  }
  /** the HUD's pieces seen now and where: the points of a plate, printed */
  async pieces() {
    const l = await this.js<
      string[]
    >(`[...document.querySelectorAll("[data-testid]")].filter((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
      return r.width > 6 && r.height > 6 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight && s.visibility !== "hidden" && s.opacity !== "0" && !e.closest("[hidden]"); })
      .map((e) => { const r = e.getBoundingClientRect(); return e.dataset.testid + " @" + ((r.left + r.width / 2) / innerWidth * 100).toFixed(1) + "," + ((r.top + r.height / 2) / innerHeight * 100).toFixed(1)
        + " (" + Math.round(r.width) + "×" + Math.round(r.height) + ") " + (e.textContent ?? "").trim().replace(/\\s+/g, " ").slice(0, 50); })`);
    console.log(l.map((x) => `    · ${x}`).join("\n"));
  }
}

/** The page's pictures from the PNGs: the part asked kept, an AVIF beside the page (here: the mini has neither magick nor avifenc). */
async function encode(id: string, list: ShotList, from: string) {
  const raw = `remote-results/guides/${id}`;
  const out = `docs/guides/img/${id}`;
  mkdirSync(raw, { recursive: true });
  mkdirSync(out, { recursive: true });
  let total = 0;
  // (the pictures already chosen, their points placed: named in the folder's file GARDE, never written over)
  const chosen = await Bun.file(`${raw}/GARDE`)
    .text()
    .then((t) => t.split(/\s+/))
    .catch(() => []);
  for (const s of list.shots) {
    if (chosen.includes(s.name)) continue;
    const png = `${from}/${s.name}.png`;
    if (!(await Bun.file(png).exists())) continue;
    const kept = `${raw}/${s.name}.png`;
    if (s.coupe) await Bun.$`magick ${png} -crop ${`${s.coupe.w}x${s.coupe.h}+${s.coupe.x}+${s.coupe.y}`} +repage ${kept}`.quiet();
    else if (png !== kept) await Bun.$`cp ${png} ${kept}`.quiet();
    await Bun.$`avifenc -q 58 -s 5 -j 3 ${kept} ${out}/${s.name}.avif`.quiet();
    const size = Bun.file(`${out}/${s.name}.avif`).size;
    total += size;
    console.log(`  ${out}/${s.name}.avif · ${(size / 1000).toFixed(0)} Ko`);
  }
  console.log(`${id} : ${(total / 1e6).toFixed(2)} Mo`);
}

if (import.meta.main) {
  const id = process.argv[2]!;
  const importAt = process.argv.indexOf("--import");
  if (importAt > 0) {
    await encode(id, (await import(`./guides/shots-${id}.ts`)).default, process.argv[importAt + 1]!);
    process.exit(0);
  }
  // (this Mac left to the other work: the mini draws them — GUIDE_SHOTS_HERE=1 to insist)
  if (!hostname().startsWith("mini") && !process.env.GUIDE_SHOTS_HERE) {
    console.error("guide-shots : les captures se font sur le mini, lancées par la session principale (KIT.md, « Les images »)");
    process.exit(2);
  }
  const at = process.argv.indexOf("--only");
  const only = at > 0 ? process.argv[at + 1]!.split(",") : null;
  const list: ShotList = (await import(`./guides/shots-${id}.ts`)).default;
  const wanted = new Set(only ?? list.shots.map((s) => s.name));
  for (const s of [...list.shots].reverse()) if (wanted.has(s.name) && s.avant) wanted.add(s.avant);
  const raw = `remote-results/guides-brut/${id}`;
  mkdirSync(raw, { recursive: true });
  // (a job of 10 minutes at most on the mini: no new shot past that, those left said — asked again by --only)
  const maxAt = process.argv.indexOf("--max");
  const until = Date.now() + (maxAt > 0 ? Number(process.argv[maxAt + 1]) : 540) * 1000;
  const left: string[] = [];
  const app = await App.boot({
    width: 1920,
    height: 1080,
    hash: list.hash ?? "scene=game:artemis",
    lang: "fr",
    tiles: true,
    telemetry: false,
  });
  // (the same page everywhere: a window on this Mac's screen is smaller — 1800 × 1169 —, its clicks and its cuts then off)
  await app.cdp.send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  const t = new Tour(app, id);
  const said: string[] = [];
  try {
    await app.waitFor("__bh.camera.piloting && !__bh.menu.state().entry", 120_000);
    await t.set({
      showFps: false,
      dynamicResolution: false,
      pixelRatio: 1,
      dof: false,
      motionBlur: 0,
      traffic: false,
      autosave: false,
      keyHints: false,
      earthPipeline: "raster",
      earthScenery: "high",
      earthSurface: "satellite",
    });
    await t.js(QUIET);
    await list.debut(t);
    for (const s of list.shots) {
      if (!wanted.has(s.name)) continue;
      if (Date.now() > until) {
        left.push(s.name);
        continue;
      }
      const t0 = Date.now();
      try {
        console.log(`▶ ${s.name}`);
        await s.do(t);
        await t.js(s.nu ? HIDE : SHOW);
        await pause(300);
        const f = `${raw}/${s.name}.png`;
        if (s.vite) await app.snap(f);
        else await app.shot(f);
        said.push(`✓ ${s.name} · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      } catch (e) {
        said.push(`✗ ${s.name} : ${(e as Error).message.slice(0, 300)}`);
        await app.snap(`${raw}/${s.name}-echec.png`).catch(() => {});
      } finally {
        await t.js(SHOW).catch(() => {});
        await s.apres?.(t).catch((e) => console.log(`    après ${s.name} : ${(e as Error).message}`));
      }
    }
  } finally {
    console.log(said.join("\n"));
    if (left.length) console.log(`RESTE : ${left.join(",")}`);
    if (app.cdp.errors.length) console.log(`erreurs de la page : ${app.cdp.errors.slice(0, 5).join(" | ")}`);
    app.close();
    stopServer();
  }
  // (a handle left open by the page's data cache kept the job alive after its last picture)
  process.exit(0);
}
