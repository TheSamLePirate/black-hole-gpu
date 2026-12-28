// The auto exposure on the film's clock. The game eases it on the page's (renderer.ts readMeter), and a film's frames come 0.5 to 2 s
// apart: the meter took each for a still view, held the exposure until it was a stop off, then jumped there in one frame — the night
// landing went dark for eight frames over the runway's lights, the plasma's and Hubble's shots stepped, the lift-off was one white flash
// (« ATLANTIS », 27 Dec 2026, every frame scanned). While a film runs, the renderer's own writes are left out and each frame moves the
// exposure by its 1/fps s, at the game's two paces; a cut finds its exposure before its first frame is kept (Director.exposed).

/** the exposure held by a film: its value [EV], whether it closes down from a dazzle */
export interface FilmEV {
  ev: number;
  dazzled: boolean;
}

/** one frame of `dt` s towards the meter's `target` [EV]: closing down over 1 s (a third of that from 1.5 EV over, until within 0.4: an
 *  engine lit in the frame), opening over 2.5 s. (Given to the page as its own text: nothing from outside it.) */
export function easeFilmEV(s: FilmEV, target: number, dt: number): FilmEV {
  if (!Number.isFinite(target)) return s;
  const gap = target - s.ev;
  const dazzled = gap < -1.5 || (s.dazzled && gap < -0.4);
  const tau = dazzled ? 0.35 : gap < 0 ? 1 : 2.5;
  return { ev: s.ev + gap * (1 - Math.exp(-dt / tau)), dazzled };
}

/** the page's: the exposure taken over by the film (once), `free` while it settles at a cut — the renderer's own writes let through */
const OWN = `const own = () => { const r = __bh.renderer; if (r.__filmEV) return r.__filmEV; if (typeof r.autoEVDrawn !== "number") return null;
  const h = { ev: r.autoEVDrawn, dazzled: false, free: false };
  Object.defineProperty(r, "autoEVDrawn", { configurable: true, enumerable: true, get: () => h.ev, set: (x) => { if (h.free) h.ev = x; } });
  return (r.__filmEV = h); }`;

/** before a film's frame: the exposure moved one frame towards the meter's last reading (`steady`: left where its cut found it) */
export const exposureStep = (dt: number, steady = false) =>
  `{ ${OWN}; const h = own(), r = __bh.renderer; if (h && __bh.settings.autoExposure && !${steady}) { h.free = false;
    Object.assign(h, (${easeFilmEV.toString()})(h, r.exposureGap + h.ev, ${dt})); } }`;

/** at a cut: a frame drawn over the scene, the exposure put at the meter's reading; the gap left [EV] */
export const EXPOSURE_SETTLE = `(() => { ${OWN}; const h = own(), r = __bh.renderer; if (h) { h.free = true; h.dazzled = false; }
  __bh.film.converge(1); r.settleExposure?.(); if (h) h.free = false; return r.exposureGap ?? 0; })()`;

/** the film over: the exposure the renderer's again */
export const EXPOSURE_BACK = `{ const r = __bh.renderer, h = r?.__filmEV; if (h) { delete r.__filmEV;
  Object.defineProperty(r, "autoEVDrawn", { configurable: true, enumerable: true, writable: true, value: h.ev }); } }`;
