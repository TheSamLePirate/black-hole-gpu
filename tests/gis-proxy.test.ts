// The GIS proxy (server/gis-proxy.ts — docs/PLAN-GIS-VIEWER-AAA.md §6, Sam's decision of 5 Dec 2026): it opens onto the
// public Internet only, for the game's pages only, bounded; HTML never served as a page.

import { describe, expect, test } from "bun:test";
import { createGisProxy, GIS_PROXY, type Lookup, privateAddress, refuseUrl } from "../server/gis-proxy";

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

const PUBLIC: Lookup = async () => ["93.184.216.34"];
const ORIGIN = "https://samlepirate.org";
const ask = (url: string, origin: string | null = ORIGIN) =>
  new Request(`https://stream.samlepirate.org/gis-proxy?url=${encodeURIComponent(url)}`, { headers: origin ? { origin } : {} });

describe("addresses", () => {
  test("private, loopback, link-local, CGNAT, metadata, IPv6 local: refused", () => {
    for (const ip of [
      "10.0.0.1",
      "127.0.0.1",
      "172.17.0.2",
      "192.168.1.4",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:10.0.0.1",
      "224.0.0.1",
    ])
      expect(privateAddress(ip)).toBe(true);
    for (const ip of ["93.184.216.34", "2606:2800:220:1::1", "8.8.8.8"]) expect(privateAddress(ip)).toBe(false);
  });
  test("URLs: scheme, port, credentials, local names, every address of the host", async () => {
    expect(await refuseUrl("https://wms.example/wms", PUBLIC)).toBeNull();
    expect(await refuseUrl("http://wms.example:8080/geoserver/wms", PUBLIC)).toBeNull();
    expect(await refuseUrl("file:///etc/passwd", PUBLIC)).toBe("only http and https");
    expect(await refuseUrl("https://wms.example:22/", PUBLIC)).toContain("port");
    expect(await refuseUrl("https://u:p@wms.example/", PUBLIC)).toContain("credentials");
    expect(await refuseUrl("http://localhost/", PUBLIC)).toBe("a local host");
    expect(await refuseUrl("http://169.254.169.254/latest", PUBLIC)).toBe("a private address");
    expect(await refuseUrl("http://kerr/", async () => ["172.18.0.3"])).toBe("a private address");
    expect(await refuseUrl("http://mixed.example/", async () => ["93.184.216.34", "10.1.1.1"])).toBe("a private address");
    expect(await refuseUrl("http://nowhere.example/", async () => Promise.reject(new Error("ENOTFOUND")))).toBe("host not found");
  });
});

describe("the proxy", () => {
  const make = (fetchImpl: Fetcher, lookup: Lookup = PUBLIC) =>
    createGisProxy({ allowedOrigin: (o) => o === ORIGIN, fetch: fetchImpl, lookup, now: () => 0 });

  test("a tile handed back with CORS, sandboxed, no cookie sent", async () => {
    let sent: RequestInit | undefined;
    const p = make((async (_u: string, init?: RequestInit) => {
      sent = init;
      return new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png", "set-cookie": "a=b" } });
    }) as Fetcher);
    const r = await p.handle(ask("http://wms.example/wms?REQUEST=GetMap"), "1.2.3.4");
    expect(r.status).toBe(200);
    expect(r.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(r.headers.get("content-security-policy")).toContain("sandbox");
    expect(r.headers.get("set-cookie")).toBeNull();
    expect((sent?.headers as Record<string, string> | undefined)?.cookie).toBeUndefined();
    expect(new Uint8Array(await r.arrayBuffer()).length).toBe(4);
  });
  test("other sites' pages, no origin, POST: refused", async () => {
    const p = make((async () => new Response("x")) as Fetcher);
    expect((await p.handle(ask("http://wms.example/", "https://evil.example"), "a")).status).toBe(403);
    expect((await p.handle(ask("http://wms.example/", null), "a")).status).toBe(403);
    expect((await p.handle(new Request("https://s/gis-proxy?url=x", { method: "POST", headers: { origin: ORIGIN } }), "a")).status).toBe(
      405,
    );
  });
  test("a page of the proxy's own server (no Origin, Sec-Fetch-Site same-origin): served; another site's, or no word: refused", async () => {
    const p = make((async () => new Response("abcd", { headers: { "content-type": "image/png" } })) as Fetcher);
    const own = (site: string | null, host = ORIGIN) =>
      new Request(`${host}/gis-proxy?url=${encodeURIComponent("https://wms.example/a.png")}`, {
        headers: site ? { "sec-fetch-site": site } : {},
      });
    expect((await p.handle(own("same-origin"), "a")).status).toBe(200);
    expect((await p.handle(own("cross-site"), "a")).status).toBe(403);
    expect((await p.handle(own(null), "a")).status).toBe(403);
    // (same-origin on a server whose own origin is not the game's)
    expect((await p.handle(own("same-origin", "https://other.example"), "a")).status).toBe(403);
  });
  test("a type that is no media type (« None »): read as bytes, handed back as octet-stream", async () => {
    const p = make((async () => new Response("PK\u0003\u0004", { headers: { "content-type": "None" } })) as Fetcher);
    const r = await p.handle(ask("https://developers.example/a.kmz"), "a");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/octet-stream");
  });
  test("a redirect to a private address is checked again and refused", async () => {
    const p = make(
      (async (u: string) =>
        u.includes("wms.example")
          ? new Response(null, { status: 302, headers: { location: "http://internal.example/admin" } })
          : new Response("secret")) as Fetcher,
      async (h) => (h === "internal.example" ? ["10.0.0.5"] : ["93.184.216.34"]),
    );
    const r = await p.handle(ask("http://wms.example/wms"), "a");
    expect(r.status).toBe(403);
    expect(await r.text()).toContain("private");
  });
  test("HTML handed back as text, other kinds refused, size bounded", async () => {
    const html = make((async () => new Response("<script>x</script>", { headers: { "content-type": "text/html" } })) as Fetcher);
    const r = await html.handle(ask("http://wms.example/info"), "a");
    expect(r.headers.get("content-type")).toStartWith("text/plain");
    const exe = make((async () => new Response("MZ", { headers: { "content-type": "application/x-msdownload" } })) as Fetcher);
    expect((await exe.handle(ask("http://wms.example/x.exe"), "a")).status).toBe(415);
    const big = make(
      (async () =>
        new Response(
          new ReadableStream({
            start(c) {
              for (let i = 0; i < 40; i++) c.enqueue(new Uint8Array(2 ** 20));
              c.close();
            },
          }),
          {
            headers: { "content-type": "image/png" },
          },
        )) as Fetcher,
    );
    expect((await big.handle(ask("http://wms.example/huge.png"), "a")).status).toBe(413);
  });
  test("the pace: a player beyond the burst is told to slow down", async () => {
    const p = make((async () => new Response("x", { headers: { "content-type": "image/png" } })) as Fetcher);
    let last = 0;
    for (let i = 0; i <= GIS_PROXY.burst; i++) last = (await p.handle(ask("http://wms.example/t"), "9.9.9.9")).status;
    expect(last).toBe(429);
    expect((await p.handle(ask("http://wms.example/t"), "8.8.8.8")).status).toBe(200);
  });
});
