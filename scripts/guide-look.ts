// Looks at a guide (docs/guides/<id>.html) in a headless Chrome of its own — a static page, no WebGPU: outside the lab's Chrome lock —:
// one picture a chapter, and what a reader would trip over (the page wider than the screen, a script's error, a broken image, a text
// under the contrast asked).
//
//   bun scripts/guide-look.ts ranger                 → remote-results/guides-look/ranger/<n>-<chapter>.png (1440 wide)
//   bun scripts/guide-look.ts ranger --w 390         a phone's
//   bun scripts/guide-look.ts ranger --only hud,touches
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// (one at a time on this Mac: the light checks' lane, ~/.kerr-lab/light.lock)
if (!process.env.GUIDE_LOOK_LOCKED) {
  const r = Bun.spawnSync(["/usr/bin/lockf", "-k", `${process.env.HOME}/.kerr-lab/light.lock`, "bun", ...process.argv.slice(1)], {
    env: { ...process.env, GUIDE_LOOK_LOCKED: "1" },
    stdout: "inherit",
    stderr: "inherit",
  });
  process.exit(r.exitCode ?? 1);
}
const args = process.argv.slice(2);
const opt = (k: string, d: string) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : (args[i + 1] ?? d);
};
const id = args[0]!;
const W = Number(opt("w", "1440"));
const only = opt("only", "").split(",").filter(Boolean);
const OUT = resolve(import.meta.dir, `../remote-results/guides-look/${id}${W < 800 ? "-tel" : ""}`);
mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), "guide-look-"));
const port = 20000 + Math.floor(Math.random() * 20000);
const docs = resolve(import.meta.dir, "../docs");
const server = Bun.serve({
  port: 0,
  fetch: async (r) => {
    const f = Bun.file(docs + decodeURIComponent(new URL(r.url).pathname));
    return (await f.exists()) ? new Response(f) : new Response(null, { status: 404 });
  },
});
const chrome = Bun.spawn(
  [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "about:blank",
  ],
  { stdout: "ignore", stderr: "ignore" },
);
try {
  let ws = "";
  for (let i = 0; i < 80 && !ws; i++) {
    await Bun.sleep(150);
    const l = (await fetch(`http://127.0.0.1:${port}/json`)
      .then((r) => r.json())
      .catch(() => [])) as { type: string; webSocketDebuggerUrl: string }[];
    ws = l.find((x) => x.type === "page")?.webSocketDebuggerUrl ?? "";
  }
  const s = new WebSocket(ws);
  await new Promise((r) => (s.onopen = r));
  let n = 0;
  const wait = new Map<number, (v: unknown) => void>();
  const errors: string[] = [];
  s.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id) wait.get(m.id)?.(m.result ?? m.error);
    else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? "erreur");
  };
  const send = <T = unknown>(method: string, params: object = {}) =>
    new Promise<T>((r) => {
      wait.set(++n, r as (v: unknown) => void);
      s.send(JSON.stringify({ id: n, method, params }));
    });
  const js = async <T>(expression: string) =>
    (await send<{ result: { value: T } }>("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result.value;
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: 900, deviceScaleFactor: 1, mobile: W < 800 });
  await send("Page.navigate", { url: `http://127.0.0.1:${server.port}/guides/${id}.html` });
  await Bun.sleep(900);
  await js(
    "(async () => { for (const i of document.images) i.loading = 'eager'; await Promise.all([...document.images].map((i) => i.decode().catch(() => 0))); await document.fonts.ready; return 1; })()",
  );
  const wide = await js<
    string[]
  >(`(() => { const w = document.documentElement.clientWidth; if (document.documentElement.scrollWidth <= w) return [];
    return [...document.querySelectorAll("main *, .heros *, .pied *")].filter((e) => e.getBoundingClientRect().right > w + 1 && !e.closest(".defile")).slice(0, 6)
      .map((e) => e.tagName + "." + e.className + " " + e.textContent.trim().slice(0, 40)); })()`);
  const broken = await js<string[]>("[...document.images].filter((i) => !i.naturalWidth).map((i) => i.getAttribute('src'))");
  // (the contrast of each text on the first ground behind it, opaque or nearly — the marks on a picture are at 90 % —: 4.5, 3 for a large one)
  const pale = await js<string[]>(`(() => {
    const rgb = (c) => { const x = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
    const memo = new Map(), of = (c) => memo.get(c) ?? (memo.set(c, rgb(c)), memo.get(c));
    const lum = ([r, g, b]) => { const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const out = new Set();
    for (const e of document.querySelectorAll("main *, .barre *, .pied *")) {
      if (![...e.childNodes].some((t) => t.nodeType === 3 && t.textContent.trim()) || !e.getClientRects().length || e.closest("svg") || e.closest(".kc:not(.on)")) continue;
      let g = e, bg = null; while (g) { const c = of(getComputedStyle(g).backgroundColor); if (c[3] > 200) { bg = c; break; } g = g.parentElement; }
      const s = getComputedStyle(e), a = lum(of(s.color)), b = lum(bg ?? [255, 255, 255]), r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), px = parseFloat(s.fontSize);
      if (r < (px >= 24 ? 3 : 4.5)) out.add(r.toFixed(1) + " " + e.tagName + "." + e.className + " « " + e.textContent.trim().slice(0, 30) + " »");
    }
    return [...out].slice(0, 12); })()`);
  const parts = await js<
    { id: string; y: number; h: number }[]
  >(`(() => { const r = [{ id: "ouverture", y: 0, h: document.querySelector(".corps").offsetTop }];
    for (const s of document.querySelectorAll("main > section")) { const b = s.getBoundingClientRect(); r.push({ id: s.id, y: b.top + scrollY, h: b.height }); } return r; })()`);
  // (the contents left out of the pictures: only the chapter)
  await js(
    "(document.querySelector('.barre').style.position = 'static', document.querySelector('.sommaire')?.style.setProperty('visibility', 'hidden'), 1)",
  );
  for (const [i, p] of parts.entries()) {
    if (only.length && !only.includes(p.id)) continue;
    // (a long chapter in several pictures, legible)
    const step = W < 800 ? 2600 : 1900;
    for (let k = 0; k * step < p.h; k++) {
      const h = Math.min(step, p.h - k * step);
      if (h < 40) break;
      const r = await send<{ data: string }>("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: true,
        clip: { x: 0, y: p.y + k * step, width: W, height: h, scale: 1 },
      });
      const f = `${OUT}/${String(i).padStart(2, "0")}-${p.id}${k ? `-${k + 1}` : ""}.png`;
      await Bun.write(f, Buffer.from(r.data, "base64"));
      console.log(f);
    }
  }
  console.log(errors.length ? `✗ erreurs : ${errors.join(" | ")}` : "✓ aucune erreur de script");
  console.log(wide.length ? `✗ plus large que l'écran : ${wide.join(" | ")}` : "✓ tient dans la largeur");
  console.log(broken.length ? `✗ images cassées : ${broken.join(" ")}` : "✓ images chargées");
  console.log(pale.length ? `✗ contraste faible :\n   ${pale.join("\n   ")}` : "✓ contrastes");
  s.close();
} finally {
  chrome.kill();
  await chrome.exited;
  server.stop(true);
  rmSync(profile, { recursive: true, force: true });
}
