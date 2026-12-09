// The lab's Earth data served to a device that has no DevTools to intercept — the iPad's Safari (PLAN-REGLAGES-MACHINES
// M2, Sam 9 Dec 2026: « peut-on utiliser le cache e2e du kerr-mini sur les e2e iPad ? »). The e2e's Chrome reads the lab's
// tiles through CDP (tests/e2e/lib/earth-cache.ts); Safari over WebDriver cannot. So the game's own service worker asks this
// server first (src/sw.ts `labEarth`), when the page comes from a lab address (a tailnet name, the house's network): the tile
// from the folder (`<dir>/<host>/<sha1>.bin`, gzipped, and its `.json`), else fetched once here and kept — as the e2e does.
//
// On only when the server is started with KERR_LAB_EARTH=<folder> (kerr-mini: ~/kerr-lab/earth-data); never on the
// dedicated server (nginx, no server.ts) nor on Pages. The folder's rules are earth-cache's: what the PWA calls a tile,
// never OpenStreetMap's map tiles.
//
//   GET /lab/earth/on            200 { on: true, dir } when on, 404 otherwise (the worker's probe)
//   GET /lab/earth?u=<url>       the tile (a Range header passed on: Overture's archives), `x-kerr-lab: disk | fetched`

type EarthCache = typeof import("../tests/e2e/lib/earth-cache");

const DIR = process.env.KERR_LAB_EARTH?.replace(/^~(?=\/)/, process.env.HOME ?? "~") ?? "";
let lib: Promise<EarthCache> | null = null;
const counts = { disk: 0, fetched: 0, refused: 0, failed: 0 };

const cors = { "access-control-allow-origin": "*", "cache-control": "no-store" };

export function labEarthStatus(): Response {
  if (!DIR) return new Response(null, { status: 404 });
  return Response.json({ on: true, dir: DIR, ...counts }, { headers: cors });
}

export async function labEarth(req: Request): Promise<Response> {
  if (!DIR) return new Response(null, { status: 404 });
  const url = new URL(req.url).searchParams.get("u") ?? "";
  lib ??= import("../tests/e2e/lib/earth-cache");
  const ec = await lib;
  if (!ec.keptUrl(url)) {
    counts.refused++;
    return new Response("not a kept tile", { status: 400, headers: cors });
  }
  const range = req.headers.get("range");
  let got: { meta: { status: number; type: string; contentRange: string | null }; body: Uint8Array } | null = ec.readKept(DIR, url, range);
  let from = "disk";
  if (!got) {
    try {
      got = await ec.fetchKeep(DIR, url, range);
      from = "fetched";
    } catch (e) {
      counts.failed++;
      return new Response(String(e), { status: 502, headers: cors });
    }
  }
  counts[from as "disk" | "fetched"]++;
  const headers = new Headers({ ...cors, "content-type": got.meta.type, "x-kerr-lab": from });
  if (got.meta.contentRange) headers.set("content-range", got.meta.contentRange);
  return new Response(got.body as BodyInit, { status: got.meta.status, headers });
}
