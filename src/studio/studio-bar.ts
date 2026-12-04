// PLAN-RENDU-VIDEO-AAA RV2 — the Studio's only interface while it films (Sam, 4 Dec 2026: « pendant le rendu, l'interface de rendu doit
// être cachée, seul l'avancement et un bouton stop, mais le joueur doit voir le rendu se faire »): the page's interface hidden
// (body.studio, style.css), the view showing each frame as it is made, this bar under it — the frame, the time left, what the frame
// waits for —, and Stop.

import { t, tf } from "../i18n";
import type { Studio, StudioProgress } from "./studio";

function fmt(s: number) {
  if (!Number.isFinite(s)) return "—";
  const r = Math.max(0, Math.round(s));
  const m = Math.floor(r / 60);
  return m ? `${m} min ${String(r % 60).padStart(2, "0")} s` : `${r} s`;
}

export function mountStudioBar(studio: Studio) {
  const bar = document.createElement("div");
  bar.id = "studio-bar";
  bar.hidden = true;
  bar.dataset.testid = "studio-bar";
  bar.innerHTML = `<div class="sb-track"><div class="sb-fill"></div></div>
    <div class="sb-row"><span class="sb-text" role="status" aria-live="polite"></span>
    <button type="button" class="sb-stop">${t("Stop")}</button></div>`;
  document.body.append(bar);
  const fill = bar.querySelector<HTMLElement>(".sb-fill")!;
  const text = bar.querySelector<HTMLElement>(".sb-text")!;
  const stop = bar.querySelector<HTMLButtonElement>(".sb-stop")!;
  stop.onclick = () => {
    studio.stop();
    stop.disabled = true;
    text.textContent = t("Stopping after this frame…");
  };
  studio.watch = (p: StudioProgress | null) => {
    if (!p) {
      bar.hidden = true;
      stop.disabled = false;
      return;
    }
    bar.hidden = false;
    fill.style.width = `${((p.done / Math.max(p.frames, 1)) * 100).toFixed(1)}%`;
    const head = tf("frame {0} / {1} · ETA {2}", Math.min(p.done + 1, p.frames), p.frames, fmt(p.etaS));
    text.textContent = p.waiting ? `${head} · ${t("waited for")} ${p.waiting}` : head;
  };
}
