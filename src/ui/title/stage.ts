// A title page's picture (docs/PLAN-AVANT-JEU-AAA.md): the whole page behind its menu — the thing focused, large, drifting slowly —,
// one picture fading into the next. A picture comes in two sizes: the gallery's small one at once (it is there already), the large
// one when the focus has stayed on it a moment — a list run through asks for none. Never more than two layers in the page.

import { h } from "../kit";
import { pictureAt } from "./far";

export interface StagePicture {
  /** the picture, 1920 × 1080 */
  url: string;
  /** its small one, shown at once (none: the last picture stays until the large one is there) */
  small?: string;
  /** another, always in the site: shown when the page has none yet, and when this one cannot be had (ui/title/far.ts) */
  meanwhile?: string;
}

export interface Stage {
  el: HTMLElement;
  /** the thing focused */
  show(p: StagePicture): void;
  /** the picture shown, or on its way */
  readonly url: string;
}

/** the focus stays this long on a thing before its large picture is asked [ms] */
const DWELL_MS = 140;
/** large pictures already decoded in this page, and where: shown at once */
const ready = new Map<string, string>();

/** A page's picture, `first` at once; `extra`: what the page lays over it (a turntable, a globe). */
export function stage(first: StagePicture, ...extra: (HTMLElement | null)[]): Stage {
  const layers = h("div", { class: "tt-stage-layers" });
  const el = h(
    "div",
    { class: "tt-stage tt-preview-frame", "aria-hidden": "true" },
    layers,
    ...extra,
    h("div", { class: "tt-stage-shade" }),
  );
  let now = "";
  let timer = 0;
  const put = (src: string, soft: boolean) => {
    const old = layers.lastElementChild as HTMLElement | null;
    if (old?.getAttribute("src") === src) return;
    const img = h("img", { class: `tt-preview-art${soft ? " soft" : ""}`, src, alt: "", draggable: "false" }) as HTMLImageElement;
    // (the first has no fade: the page's own transition brings it)
    if (old) img.classList.add("coming");
    layers.append(img);
    const done = () => {
      for (const x of [...layers.children]) if (x !== img && x.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING) x.remove();
    };
    if (old) img.addEventListener("animationend", done, { once: true });
    while (layers.children.length > 3) layers.firstElementChild!.remove();
  };
  const show = (p: StagePicture) => {
    if (p.url === now) return;
    now = p.url;
    clearTimeout(timer);
    const have = ready.get(p.url);
    if (have) return put(have, false);
    const none = !layers.firstChild;
    // (the site's own picture, the page's first: at once, no fade)
    if (none && !p.small && !p.meanwhile) return put(p.url, false);
    if (p.small && p.small !== p.url) put(p.small, true);
    else if (none && p.meanwhile) put(p.meanwhile, false);
    timer = window.setTimeout(
      () =>
        void pictureAt(p.url).then((at) => {
          if (at) ready.set(p.url, at);
          if (now !== p.url || !el.isConnected) return;
          // (nowhere — offline, the server silent —: the small one stays, or the one kept for that)
          if (at) put(at, false);
          else if (!p.small && p.meanwhile) put(p.meanwhile, false);
        }),
      none ? 0 : DWELL_MS,
    );
  };
  show(first);
  return {
    el,
    show,
    get url() {
      return now;
    },
  };
}
