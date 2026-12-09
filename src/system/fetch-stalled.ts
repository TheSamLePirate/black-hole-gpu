// A download judged by its progress, not its length (the KTX2 worker's — ktx-worker.ts).

/**
 * A file's bytes, given up only when none has come for `stallMs` — not after `stallMs` in all: on the iPad over the lab's
 * tailnet (9 Dec 2026) a planet map still arriving was aborted at 30 s in every run, and the planets fell back to their JPEGs
 * (uncompressed, more memory).
 */
export async function fetchStalled(url: string, stallMs: number): Promise<Uint8Array> {
  const ac = new AbortController();
  const stalled = () => ac.abort(new Error(`stalled ${stallMs} ms: ${url}`));
  let timer = setTimeout(stalled, stallMs);
  const poke = () => {
    clearTimeout(timer);
    timer = setTimeout(stalled, stallMs);
  };
  try {
    const response = await fetch(url, { signal: ac.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
    if (!response.body) return new Uint8Array(await response.arrayBuffer());
    const parts: Uint8Array[] = [];
    let n = 0;
    const reader = response.body.getReader();
    for (;;) {
      poke();
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      n += value.byteLength;
    }
    const out = new Uint8Array(n);
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.byteLength;
    }
    return out;
  } finally {
    clearTimeout(timer);
  }
}
