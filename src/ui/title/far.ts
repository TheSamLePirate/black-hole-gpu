// The title's pictures left out of the GitHub Pages site (assets/far/, their names far-…): the hangar's films, the missions', the
// lessons' and the airports' pictures, the scenes' large ones — 5 MB, the site being at its 1 GB (docs/ASSETS.md). The game's own
// server has them, in the same build; the page on GitHub Pages asks them there when its own site has none — as the on-board
// computer's Linux image (src/obc/distro-url.ts), the monuments (src/gis/samples.ts) and the guides' pictures. No answer, or offline:
// the picture already in the site stays — nothing is waited for, nothing is said.

import { SAMPLES_SERVER } from "../../gis/samples";

/**
 * Where to ask a far picture its own site does not have: the game's server, by the same hashed name. Null: nowhere — not one of them,
 * the page already on that server, played locally (its server has them all), or offline.
 */
export function farUrl(url: string, page: string = location.href, online: boolean = navigator.onLine): string | null {
  const own = new URL(url, page);
  const name = own.pathname.split("/").pop()!;
  const local = /^(localhost|127\.|\[::1\]|10\.|192\.168\.)/.test(own.hostname) || own.hostname.endsWith(".local");
  if (!online || !name.startsWith("far-") || local || own.origin === new URL(SAMPLES_SERVER).origin) return null;
  return new URL(name, SAMPLES_SERVER).href;
}

/** Where a picture is to be asked, in order: its own site, then the server — the other way round on GitHub Pages, whose site is known
 *  not to have the far ones (no refused request first). */
export function sourcesOf(url: string, page: string = location.href, online: boolean = navigator.onLine): string[] {
  const far = farUrl(url, page, online);
  if (!far) return [url];
  return new URL(page).hostname.endsWith(".github.io") ? [far, url] : [url, far];
}

/** where each far picture was found this session (null: nowhere) — asked once */
const found = new Map<string, Promise<string | null>>();

const decoded = (src: string) => {
  const im = new Image();
  im.src = src;
  return im.decode().then(
    () => src,
    () => null,
  );
};

/** A picture's address once decoded — its own site's, else the server's; null: none has it. */
export function pictureAt(url: string): Promise<string | null> {
  const known = found.get(url);
  if (known) return known;
  const [first, then] = sourcesOf(url);
  const p = decoded(first!).then((at) => at ?? (then ? decoded(then) : null));
  found.set(url, p);
  // (not found: asked again another time — the network back)
  void p.then((at) => at ?? found.delete(url));
  return p;
}
