// Where the on-board computer's Linux image is read. Debian's (72.6 MB) is left out of the GitHub Pages site — its 1 GB, as the
// monuments' KMZ (src/gis/samples.ts, docs/ASSETS.md) —: the game's server has the same pinned image and serves it, by ranges, to
// other origins (deploy/nginx.conf).
import { SAMPLES_SERVER } from "../gis/samples";

export type ObcDistro = "alpine" | "debian";

/** The image's address under the page's own site; Debian's on the game's server when the page's site has none (404). */
export async function distroUrl(distro: ObcDistro, base: string | URL, ask: typeof fetch = fetch): Promise<string> {
  const file = `obc/${distro}.erofs`;
  const own = new URL(file, base).toString();
  if (distro !== "debian") return own;
  // (no answer at all — offline —: its own address, whose failure the boot says)
  const status = await ask(own, { method: "HEAD" }).then(
    (r) => r.status,
    () => 0,
  );
  return status === 404 ? new URL(file, SAMPLES_SERVER).toString() : own;
}
