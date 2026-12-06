// The GIS viewer's network access (docs/PLAN-GIS-VIEWER-AAA.md §6.1): a source's bytes fetched straight from the page
// when its server allows it (CORS, HTTPS from the HTTPS page), else through the game's GIS proxy (server/gis-proxy.ts —
// Sam's decision of 5 Dec 2026): the dev server's own on localhost, the room server's in production.

import type { Access } from "./model";

/** The proxy's base: the dev server's own (localhost), else the room server's. */
export function gisProxyBase(loc: { hostname: string; protocol: string; host: string } | undefined = globalThis.location): string {
  if (loc && /^(localhost|127\.0\.0\.1)$/.test(loc.hostname)) return `${loc.protocol}//${loc.host}`;
  return "https://stream.samlepirate.org";
}

/** A URL as the page asks it: as is (direct), or through the proxy. */
export function viaAccess(url: string, access: Access, base?: string): string {
  return access === "proxy" ? `${base ?? gisProxyBase()}/gis-proxy?url=${encodeURIComponent(url)}` : url;
}

/** Whether the page could never fetch the URL itself: plain http from an HTTPS page (mixed content). */
export function mixedContent(url: string, page: { protocol: string; hostname: string } = location): boolean {
  try {
    const u = new URL(url);
    return page.protocol === "https:" && u.protocol === "http:" && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname);
  } catch {
    return false;
  }
}

export class GisFetchError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

/**
 * The first fetch of a source (its capabilities, its file): straight when it can, else through the proxy — the access that
 * worked returned with the answer, kept by the source for all its later requests.
 */
export async function probeFetch(
  url: string,
  o: {
    signal?: AbortSignal;
    fetch?: typeof fetch;
    page?: { protocol: string; hostname: string; host: string };
    /** (E4) through the game's proxy at once, the direct request not tried (the import's « by the proxy ») */
    proxy?: boolean;
  } = {},
): Promise<{ access: Access; res: Response }> {
  const get = o.fetch ?? fetch;
  const page = o.page ?? location;
  if (!o.proxy && !mixedContent(url, page))
    try {
      const res = await get(url, { mode: "cors", credentials: "omit", signal: o.signal });
      return { access: "direct", res };
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      // (refused by CORS, or unreachable from here: the proxy tried)
    }
  let res: Response;
  try {
    res = await get(viaAccess(url, "proxy", gisProxyBase(page)), { credentials: "omit", signal: o.signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new GisFetchError("the GIS proxy is unreachable");
  }
  if (!res.ok && res.headers.get("content-type")?.includes("application/json")) {
    const why = ((await res.json().catch(() => ({}))) as { error?: string }).error;
    if (why) throw new GisFetchError(`proxy: ${why}`, res.status);
  }
  return { access: "proxy", res };
}

/** A later fetch of a source's resource, by its access. */
export async function gisFetch(url: string, access: Access, signal?: AbortSignal): Promise<Response> {
  const res = await fetch(viaAccess(url, access), { mode: "cors", credentials: "omit", signal });
  if (!res.ok) throw new GisFetchError(`HTTP ${res.status}`, res.status);
  return res;
}
