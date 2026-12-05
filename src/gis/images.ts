// The GIS viewer's pictures that are not tiles (docs/PLAN-GIS-VIEWER-AAA.md G4): KML icons and ground overlays' images — from a
// KMZ (a blob URL of its entry: offline) or from the Internet (straight or through the game's proxy: the URL is already the
// one to ask). Fetched once, decoded off the main thread (createImageBitmap), the most recent kept; a failure is kept too (not
// asked again every frame). `onReady` lets the drawers draw again.

export class GisImages {
  private map = new Map<string, ImageBitmap | "loading" | "error">();
  private inflight = 0;
  private queue: string[] = [];
  /** pictures in, failed */
  stats = { loaded: 0, failed: 0 };
  constructor(
    private onReady: () => void,
    private max = 256,
    private parallel = 6,
  ) {}

  /** The picture at a URL (blob:, data:, http(s)), or null while it comes (asked now). */
  get(url: string): ImageBitmap | null {
    const v = this.map.get(url);
    if (v === undefined) {
      if (typeof createImageBitmap !== "function") return null;
      this.map.set(url, "loading");
      this.queue.push(url);
      this.pump();
      return null;
    }
    if (v === "loading" || v === "error") return null;
    this.map.delete(url);
    this.map.set(url, v);
    return v;
  }

  private pump() {
    while (this.inflight < this.parallel && this.queue.length) {
      const url = this.queue.shift()!;
      this.inflight++;
      fetch(url, { mode: "cors", credentials: "omit" })
        .then(async (r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const b = await r.blob();
          // (an exception document in place of the picture: none)
          if (b.type && !b.type.startsWith("image/") && b.type !== "application/octet-stream") throw new Error(b.type);
          return createImageBitmap(b);
        })
        .then(
          (b) => {
            this.map.set(url, b);
            this.stats.loaded++;
            this.trim();
            this.onReady();
          },
          () => {
            this.map.set(url, "error");
            this.stats.failed++;
          },
        )
        .finally(() => {
          this.inflight--;
          this.pump();
        });
    }
  }

  private trim() {
    for (const [k, v] of this.map) {
      if (this.map.size <= this.max) break;
      if (v === "loading") continue;
      if (v !== "error") v.close();
      this.map.delete(k);
    }
  }

  /** Forgets the pictures of some URLs (a source removed: its blob URLs revoked). */
  drop(urls: Iterable<string>) {
    for (const u of urls) {
      const v = this.map.get(u);
      if (v && v !== "loading" && v !== "error") v.close();
      this.map.delete(u);
    }
  }
}
