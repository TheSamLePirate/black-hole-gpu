// The intro's Worker (PLAN-TITRE-AAA E1): the black hole and the loading orb drawn on the canvases the page handed over
// (OffscreenCanvas) — their frames never wait for the main thread, busy compiling the game. Started by index.html itself, before the
// game's script is here; src/intro/intro.ts takes it over: the screen's size, the orb's state, the sequence passed, the title
// reached, a page over it, when to stop. Built on its own: server.ts /intro-worker.js, build-pages.

import type { OrbState } from "./orb";
import { IntroPainter, type PainterInit } from "./painter";

export type IntroMessage =
  | ({ type: "init" } & PainterInit)
  | { type: "size"; w: number; h: number; dpr: number }
  | { type: "orb"; state: OrbState | null }
  /** the Milky Way's picture, fetched here */
  | { type: "sky"; url: string }
  | { type: "skip" }
  | { type: "dock" }
  /** the pointer over the title, −1…1 from its middle: the camera leans that way, a little */
  | { type: "look"; x: number; y: number }
  /** the player moved: the picture, stopped when nobody is there, goes on */
  | { type: "wake" }
  | { type: "rest"; on: boolean }
  /** its figures asked (__bh.intro(): the tests) */
  | { type: "stats" }
  | { type: "stop" };

let painter: IntroPainter | null = null;

self.onmessage = (e: MessageEvent<IntroMessage>) => {
  const m = e.data;
  if (m.type === "init") {
    painter = new IntroPainter(m);
    painter.run();
    (self as unknown as Worker).postMessage({ type: "ready", mode: painter.mode });
  } else if (m.type === "size") painter?.size(m.w, m.h, m.dpr);
  else if (m.type === "orb") painter?.setOrb(m.state);
  else if (m.type === "skip") painter?.skip();
  else if (m.type === "dock") painter?.dock();
  else if (m.type === "look") painter?.look(m.x, m.y);
  else if (m.type === "wake") painter?.wake();
  else if (m.type === "rest") painter?.rest(m.on);
  else if (m.type === "stats") (self as unknown as Worker).postMessage({ type: "stats", gpuMs: painter?.gpuMs ?? 0 });
  else if (m.type === "sky") {
    // (after what the first image needs: a low priority; without it, the shader's stars alone)
    void fetch(m.url, { priority: "low" } as RequestInit)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => createImageBitmap(b))
      .then((i) => painter?.milkyWay(i))
      .catch((err) => console.warn("The title's Milky Way did not come:", err));
  } else if (m.type === "stop") {
    painter?.stop();
    painter = null;
    self.close();
  }
};
