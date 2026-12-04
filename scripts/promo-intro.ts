#!/usr/bin/env bun
// The trailer's cards in the game's own iconography (PV5 — Sam, 4 Dec 2026: « garde l'iconographie de l'intro du jeu et du title
// screen »): the intro itself — index.html's #loading markup, src/intro/intro.css, the game's fonts (Rajdhani, Inter) and its emblem
// (assets/title/kerr-mark.webp) — filmed by headless Chrome frame by frame on a transparent background, its CSS animations held and
// set to each frame's time (document.getAnimations(): no real-time capture, no dropped frame), into a ProRes 4444 clip with alpha that
// scripts/promo-cut.ts lays over the montage (a card's `clip`).
//
//   bun scripts/promo-intro.ts studio out.mov            the studio: the line of light, SAMLEPIRATE out of the blur, « présente »
//   bun scripts/promo-intro.ts hero out.mov              the name: KERR's letters closing in, lit, the emblem, the line, © SamLePirate
//   bun scripts/promo-intro.ts act out.mov "TITLE" "sub"  an act's card: the studio's move (line, letters, sub) on any words
//
// Options (env): PROMO_INTRO_W / _H (1280×720, drawn at twice the pixels then reduced), PROMO_INTRO_FPS (24),
// PROMO_INTRO_LOW (an act's card on the frame's lower third: 1, the default; 0 centred).

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

/** each kind's stretch of the intro's timeline [s] (src/intro/intro.css: the studio 0.4–3.2 s, the name from 3.2 s, the logo from 5 s,
 *  the line and the credit from 5.9 s, all in by 6.8 s) */
export const SPANS = { studio: [0.3, 3.3], hero: [3.0, 8.4], act: [0.3, 3.3] } as const;
export type IntroKind = keyof typeof SPANS;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** the intro's markup, as the game ships it (index.html's #loading, up to the HUD) */
export function introMarkup(html: string): string {
  const a = html.indexOf('<div id="loading" class="intro"');
  const b = html.indexOf('<div id="hud"', a);
  if (a < 0 || b < 0) throw new Error("index.html: no #loading intro block");
  return html.slice(a, b);
}

/** an act card's letters, each with its distance from the middle (the studio's closing-in, intro.css .in-studio-name i) */
export function letters(word: string): string {
  const cs = [...word];
  const mid = (cs.length - 1) / 2;
  return cs.map((c, i) => `<i style="--k:${Math.round(i - mid)}">${c === " " ? "&nbsp;" : esc(c)}</i>`).join("");
}

/** the page filmed: the game's CSS (by file URL), the markup, the transparent background, what the kind does not show hidden */
export function page(kind: IntroKind, markup: string, title = "", sub = "", low = true): string {
  const css = (p: string) => `<link rel="stylesheet" href="file://${join(ROOT, p)}">`;
  const body =
    kind === "act"
      ? `<div id="loading" class="intro act${low ? " low" : ""}"><div class="in-studio" aria-hidden="true"><i class="in-bloom"></i><i class="in-flare"></i>` +
        `<b class="in-studio-name">${letters(title)}</b>${sub ? `<span class="in-studio-sub">${esc(sub)}</span>` : ""}</div></div>`
      : markup.replaceAll('src="./assets/', `src="file://${ROOT}/assets/`);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">${css("src/fonts.css")}${css("src/intro/intro.css")}<style>
  html, body { margin: 0; background: transparent !important; }
  #loading.intro { background: transparent; }
  #loading :is(.in-bg, .in-load, .in-skip) { display: none !important; }
  ${kind === "studio" ? "#loading :is(.in-hero, .in-credit) { display: none; }" : ""}
  ${kind === "hero" ? "#loading .in-studio { display: none; }" : ""}
  /* (an act's card over the film: a shade under its words, the sub in the line's amber; on the lower third) */
  #loading.act .in-studio-name { text-shadow: 0 0 18px rgba(255, 190, 120, 0.35), 0 0 14px rgba(0, 0, 0, 0.55), 0 1px 3px rgba(0, 0, 0, 0.6); }
  #loading.act .in-studio-sub { color: #ffc27a; text-transform: none; letter-spacing: 0.26em; margin-right: -0.26em; font: 600 16px Rajdhani, system-ui, sans-serif;
    text-shadow: 0 0 8px rgba(0, 0, 0, 0.9), 0 1px 2px rgba(0, 0, 0, 0.9); }
  #loading.act.low .in-studio { place-items: end center; padding-bottom: 24vh; box-sizing: border-box; }
  #loading.act .in-bloom { opacity: 0.7; }
</style></head><body>${body}</body></html>`;
}

/** a minimal DevTools client: one page, commands answered in order */
async function devtools(port: number) {
  let list: { type: string; webSocketDebuggerUrl: string }[] = [];
  for (let i = 0; i < 100 && !list.some((t) => t.type === "page"); i++) {
    try {
      list = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as typeof list;
    } catch {}
    if (!list.some((t) => t.type === "page")) await Bun.sleep(100);
  }
  const target = list.find((t) => t.type === "page");
  if (!target) throw new Error("Chrome: no page to drive");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => {
    ws.onopen = r;
    ws.onerror = j;
  });
  let id = 0;
  const wait = new Map<number, (m: { result?: unknown; error?: { message: string } }) => void>();
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id && wait.has(m.id)) {
      wait.get(m.id)!(m);
      wait.delete(m.id);
    }
  };
  const send = <T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}) =>
    new Promise<T>((r, j) => {
      const n = ++id;
      wait.set(n, (m) => (m.error ? j(new Error(`${method}: ${m.error.message}`)) : r(m.result as T)));
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  return { send, close: () => ws.close() };
}

async function main() {
  const [kindArg, outArg, title = "", sub = ""] = process.argv.slice(2);
  if (!kindArg || !outArg || !(kindArg in SPANS))
    throw new Error("usage: bun scripts/promo-intro.ts studio|hero|act out.mov [title] [sub]");
  const kind = kindArg as IntroKind;
  if (kind === "act" && !title) throw new Error("an act's card needs its words");
  const W = Number(process.env.PROMO_INTRO_W ?? 1280);
  const H = Number(process.env.PROMO_INTRO_H ?? 720);
  const FPS = Number(process.env.PROMO_INTRO_FPS ?? 24);
  const low = process.env.PROMO_INTRO_LOW !== "0";
  const out = resolve(outArg);
  const work = `${out}.frames`;
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  const html = join(work, "page.html");
  writeFileSync(html, page(kind, introMarkup(readFileSync(join(ROOT, "index.html"), "utf8")), title, sub, low));

  const port = 9500 + Math.floor(Math.random() * 400);
  const chrome = Bun.spawn(
    [
      CHROME,
      "--headless=new",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${join(work, "chrome")}`,
      "--hide-scrollbars",
      "--allow-file-access-from-files",
      "--force-color-profile=srgb",
      `--window-size=${W},${H}`,
      "about:blank",
    ],
    { stdout: "ignore", stderr: "ignore" },
  );
  try {
    const cdp = await devtools(port);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile: false });
    await cdp.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
    await cdp.send("Page.enable");
    await cdp.send("Page.navigate", { url: `file://${html}` });
    // (the fonts and the emblem in before the first frame; every animation held from there)
    const ready = `(async () => { for (let i = 0; i < 100 && document.readyState !== "complete"; i++) await new Promise((r) => setTimeout(r, 50));
      await document.fonts.ready; await Promise.all([...document.images].map((im) => im.decode().catch(() => {})));
      for (const a of document.getAnimations()) a.pause();
      return { anims: document.getAnimations().length, fonts: [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family + " " + f.weight) }; })()`;
    const r = await cdp.send<{ result: { value: { anims: number; fonts: string[] } } }>("Runtime.evaluate", {
      expression: ready,
      awaitPromise: true,
      returnByValue: true,
    });
    const info = r.result.value;
    if (!info.anims) throw new Error("the intro's page runs no animation (its CSS not loaded?)");
    if (!info.fonts.some((f) => f.startsWith("Rajdhani"))) throw new Error(`Rajdhani not loaded (${info.fonts.join(", ")})`);
    const [t0, t1] = SPANS[kind];
    const n = Math.round((t1 - t0) * FPS);
    for (let f = 0; f < n; f++) {
      const ms = (t0 + f / FPS) * 1000;
      await cdp.send("Runtime.evaluate", {
        expression: `for (const a of document.getAnimations()) { a.pause(); a.currentTime = ${ms.toFixed(3)}; } 0`,
      });
      const shot = await cdp.send<{ data: string }>("Page.captureScreenshot", { format: "png", fromSurface: true });
      await Bun.write(join(work, `f${String(f).padStart(4, "0")}.png`), Buffer.from(shot.data, "base64"));
    }
    cdp.close();
    // (a clip with its alpha: ProRes 4444, reduced to the film's size)
    await Bun.$`ffmpeg -y -loglevel error -framerate ${FPS} -i ${join(work, "f%04d.png")} -vf scale=${W}:${H}:flags=lanczos,format=yuva444p10le -c:v prores_ks -profile:v 4444 -alpha_bits 16 ${out}`;
    console.log(
      `${kind}${title ? ` « ${title}${sub ? ` / ${sub}` : ""} »` : ""}: ${out} · ${n} frames (${(n / FPS).toFixed(2)} s, the intro's ${t0}–${t1} s) · ${info.anims} animations · ${info.fonts.join(", ")}`,
    );
    if (process.env.PROMO_INTRO_KEEP !== "1") rmSync(work, { recursive: true, force: true });
  } finally {
    chrome.kill();
  }
}

if (import.meta.main) await main();
