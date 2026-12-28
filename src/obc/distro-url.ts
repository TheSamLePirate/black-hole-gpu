// Where the on-board computer's Linux image is read. Debian's (77.8 MB) is left out of the GitHub Pages site — its 1 GB, as the
// monuments' KMZ (src/gis/samples.ts, docs/ASSETS.md) —: the game's server has the same pinned image and serves it, by ranges, to
// other origins (deploy/nginx.conf).
import { SAMPLES_SERVER } from "../gis/samples";
import { distroSize, UNKERNEL_RELEASE } from "./release";

export type ObcDistro = "alpine" | "debian";

/**
 * The image's address under the page's own site (its release in it: another release's never read from the cache for this one's);
 * Debian's on the game's server when the page's site has none (404). An image of another size there — the server not yet at this
 * release — is refused in clear rather than started under a kernel it was not made for.
 */
export async function distroUrl(distro: ObcDistro, base: string | URL, ask: typeof fetch = fetch): Promise<string> {
  const file = `obc/${distro}.erofs?v=${UNKERNEL_RELEASE}`;
  const own = new URL(file, base).toString();
  if (distro !== "debian") return own;
  // (no answer at all — offline —: its own address, whose failure the boot says)
  const status = await ask(own, { method: "HEAD" }).then(
    (r) => r.status,
    () => 0,
  );
  if (status !== 404) return own;
  const far = new URL(file, SAMPLES_SERVER).toString();
  const size = await ask(far, { method: "HEAD" }).then(
    (r) => (r.ok ? Number(r.headers.get("content-length")) : 0),
    () => 0,
  );
  if (size > 0 && size !== distroSize(distro))
    throw new Error(`the server's ${distro} image is another release's (${size} bytes): try again later, or use Alpine`);
  return far;
}
