// Async deep-sky cutout loader for the AAA Telescope.
// Fetches TAN WCS cutouts from CDS HiPS2FITS (direct CORS, with /gis-proxy fallback),
// manages a byte-bounded LRU cache, cancels stale requests via AbortController + generation tokens,
// maintains a 2-tier stack (wide fallback + sharp primary) so pan/zoom stays seamless,
// and exposes synthetic test-pattern injection for deterministic E2E/unit verification.

import type { Vec3 } from "../physics";
import { gisProxyBase } from "../gis/net";
import { buildTanWcs, cutoutCoversView, getSurvey, hips2fitsUrl, surveyCoversDec, type SurveyId, type TanWcs } from "./surveys";

export type DeepSkyStatus = "off" | "loading" | "ready" | "out-of-coverage" | "offline" | "error";

export interface DeepSkyLoaderState {
  enabled: boolean;
  surveyId: SurveyId;
  status: DeepSkyStatus;
  error: string | null;
  /** Currently displayed primary cutout WCS (or null) */
  primaryWcs: TanWcs | null;
  /** Currently displayed wide fallback cutout WCS (or null) */
  fallbackWcs: TanWcs | null;
  /** Total bytes held in LRU cache */
  cacheBytes: number;
  /** Number of cutouts in cache */
  cacheCount: number;
  /** Last fetch duration [ms] */
  lastFetchMs: number | null;
}

interface CacheEntry {
  key: string;
  wcs: TanWcs;
  bitmap: ImageBitmap;
  bytes: number;
  usedAt: number;
}

export interface DeepSkyLoaderHost {
  onCutout(slot: "primary" | "fallback", wcs: TanWcs, source: ImageBitmap | Uint8Array): void;
  onClear(slot: "primary" | "fallback" | "all"): void;
  onStateChange(state: DeepSkyLoaderState): void;
  requestRender(): void;
}

const MAX_CACHE_BYTES = 48 * 1024 * 1024; // 48 MiB bounded LRU cache
const DEBOUNCE_MS = 220;
const CUTOUT_SIZE = 1024;
const CUTOUT_FALLBACK_SIZE = 512;

export class DeepSkyLoader {
  private enabled = false;
  private surveyId: SurveyId = "dss2";
  private status: DeepSkyStatus = "off";
  private error: string | null = null;
  private primaryWcs: TanWcs | null = null;
  private fallbackWcs: TanWcs | null = null;
  private lastFetchMs: number | null = null;

  private gen = 0;
  private abort: AbortController | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private cache = new Map<string, CacheEntry>();
  private cacheBytes = 0;
  private syntheticActive = false;

  /** Last view parameters for immediate refetch on survey change */
  private lastView: { raDeg: number; decDeg: number; icrs: Vec3; fovDeg: number; aspect: number } | null = null;

  constructor(private host: DeepSkyLoaderHost) {}

  getState(): DeepSkyLoaderState {
    return {
      enabled: this.enabled,
      surveyId: this.surveyId,
      status: this.status,
      error: this.error,
      primaryWcs: this.primaryWcs,
      fallbackWcs: this.fallbackWcs,
      cacheBytes: this.cacheBytes,
      cacheCount: this.cache.size,
      lastFetchMs: this.lastFetchMs,
    };
  }

  private emit() {
    this.host.onStateChange(this.getState());
  }

  setEnabled(on: boolean): void {
    if (this.enabled === on) return;
    this.enabled = on;
    if (!on) {
      this.cancelPending();
      this.syntheticActive = false;
      this.status = "off";
      this.error = null;
      this.emit();
      this.host.requestRender();
      return;
    }
    this.error = null;
    if (this.lastView) {
      this.syncView(this.lastView.raDeg, this.lastView.decDeg, this.lastView.icrs, this.lastView.fovDeg, this.lastView.aspect, true);
    } else {
      this.status = "loading";
      this.emit();
    }
  }

  setSurvey(id: SurveyId): void {
    if (this.surveyId === id && !this.syntheticActive) return;
    this.surveyId = id;
    this.syntheticActive = false;
    this.cancelPending();
    this.primaryWcs = null;
    this.fallbackWcs = null;
    this.host.onClear("all");
    this.error = null;
    if (this.enabled && this.lastView) {
      this.syncView(this.lastView.raDeg, this.lastView.decDeg, this.lastView.icrs, this.lastView.fovDeg, this.lastView.aspect, true);
    } else {
      this.emit();
    }
    this.host.requestRender();
  }

  /** Injects a synthetic RGBA WCS image directly (for unit/E2E verification, bypassing network). */
  injectSynthetic(wcs: TanWcs, rgba: Uint8Array): void {
    this.cancelPending();
    this.syntheticActive = true;
    this.enabled = true;
    this.primaryWcs = wcs;
    this.fallbackWcs = null;
    this.status = "ready";
    this.error = null;
    this.host.onClear("fallback");
    this.host.onCutout("primary", wcs, rgba);
    this.emit();
    this.host.requestRender();
  }

  /** Clears synthetic override and cancels any in-flight fetch (e.g. when closing telescope). */
  resetSession(): void {
    this.cancelPending();
    this.syntheticActive = false;
    this.enabled = false;
    this.status = "off";
    this.error = null;
    this.emit();
  }

  /** Called whenever the telescope camera pose or FOV updates. */
  syncView(raDeg: number, decDeg: number, icrs: Vec3, fovDeg: number, aspect: number, immediate = false): void {
    this.lastView = { raDeg, decDeg, icrs, fovDeg, aspect };
    if (!this.enabled || this.syntheticActive) return;

    const survey = getSurvey(this.surveyId);
    if (!surveyCoversDec(survey, decDeg)) {
      this.cancelPending();
      this.status = "out-of-coverage";
      this.error = null;
      this.emit();
      return;
    }

    const tanH = Math.tan((fovDeg * Math.PI) / 360);
    const viewRadiusRad = Math.atan(tanH * Math.hypot(1, aspect));
    const viewHovDeg = (2 * Math.atan(tanH * aspect) * 180) / Math.PI;

    // If current primary cutout already covers the view at good resolution, nothing to fetch!
    if (this.primaryWcs && cutoutCoversView(this.primaryWcs, icrs, viewRadiusRad, viewHovDeg)) {
      if (this.status !== "ready") {
        this.status = "ready";
        this.error = null;
        this.emit();
      }
      return;
    }

    // Check if an existing cached cutout for this survey covers the view immediately
    const cachedBest = this.findBestCached(survey.id, icrs, viewRadiusRad, viewHovDeg);
    if (cachedBest) {
      cachedBest.usedAt = performance.now();
      this.promoteFallbackIfUseful();
      this.primaryWcs = cachedBest.wcs;
      this.host.onCutout("primary", cachedBest.wcs, cachedBest.bitmap);
      this.status = "ready";
      this.error = null;
      this.emit();
      this.host.requestRender();
      return;
    }

    // Also promote any wider cached cutout as fallback so there's no blank hole while loading
    const cachedWide = this.findBestCached(survey.id, icrs, viewRadiusRad, viewHovDeg, 8.0);
    if (cachedWide && cachedWide.wcs !== this.fallbackWcs) {
      this.fallbackWcs = cachedWide.wcs;
      this.host.onCutout("fallback", cachedWide.wcs, cachedWide.bitmap);
      this.host.requestRender();
    }

    // Schedule debounced fetch
    if (this.timer) clearTimeout(this.timer);
    const delay = immediate ? 0 : DEBOUNCE_MS;
    this.status = "loading";
    this.error = null;
    this.emit();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.fetchForCurrentView();
    }, delay);
  }

  private promoteFallbackIfUseful(): void {
    if (this.primaryWcs && (!this.fallbackWcs || this.primaryWcs.fovDeg > this.fallbackWcs.fovDeg)) {
      // Keep the wider cutout as fallback
      const entry = [...this.cache.values()].find((e) => e.wcs === this.primaryWcs);
      if (entry) {
        this.fallbackWcs = entry.wcs;
        this.host.onCutout("fallback", entry.wcs, entry.bitmap);
      }
    }
  }

  private findBestCached(surveyId: SurveyId, icrs: Vec3, viewRadiusRad: number, viewHovDeg: number, maxUpscale = 1.6): CacheEntry | null {
    let best: CacheEntry | null = null;
    const prefix = `${surveyId}|`;
    for (const e of this.cache.values()) {
      if (!e.key.startsWith(prefix)) continue;
      if (!cutoutCoversView(e.wcs, icrs, viewRadiusRad, viewHovDeg, maxUpscale)) continue;
      if (!best || e.wcs.fovDeg < best.wcs.fovDeg) best = e;
    }
    return best;
  }

  private cancelPending(): void {
    this.gen++;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.abort) {
      this.abort.abort();
      this.abort = null;
    }
  }

  /** Computes the optimal square TAN cutout FOV [deg] with generous pan/roll margin. */
  private targetCutoutFov(fovDeg: number, aspect: number): number {
    const tanH = Math.tan((fovDeg * Math.PI) / 360);
    const diagRad = Math.atan(tanH * Math.hypot(1, aspect));
    const diagDeg = (2 * diagRad * 180) / Math.PI;
    // 1.45× diagonal so rotating 360° or gentle panning stays inside the cutout
    // Quantize FOV to discrete powers of 1.5 for better cache reuse
    const raw = Math.min(60, Math.max(0.03, diagDeg * 1.45));
    const step = Math.ceil(Math.log(raw / 0.03) / Math.log(1.5));
    return Math.min(60, 0.03 * 1.5 ** step);
  }

  private async fetchForCurrentView(): Promise<void> {
    if (!this.enabled || this.syntheticActive || !this.lastView) return;
    const { raDeg, decDeg, fovDeg, aspect } = this.lastView;
    const survey = getSurvey(this.surveyId);
    if (!surveyCoversDec(survey, decDeg)) {
      this.status = "out-of-coverage";
      this.emit();
      return;
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      this.status = "offline";
      this.error = null;
      this.emit();
      return;
    }

    this.cancelPending();
    const myGen = this.gen;
    const ac = new AbortController();
    this.abort = ac;

    const cutoutFov = this.targetCutoutFov(fovDeg, aspect);
    const size = cutoutFov > 25 ? CUTOUT_FALLBACK_SIZE : CUTOUT_SIZE;
    const wcs = buildTanWcs(raDeg, decDeg, cutoutFov, size, size);
    const cacheKey = `${survey.id}|${raDeg.toFixed(3)}|${decDeg.toFixed(3)}|${cutoutFov.toFixed(4)}|${size}`;

    const url = hips2fitsUrl(survey, wcs);
    const t0 = performance.now();
    try {
      const blob = await this.fetchImageBlob(url, ac.signal);
      if (myGen !== this.gen || !this.enabled) return;
      const bitmap = await createImageBitmap(blob);
      if (myGen !== this.gen || !this.enabled) {
        bitmap.close();
        return;
      }
      this.lastFetchMs = Math.round(performance.now() - t0);
      this.putCache(cacheKey, wcs, bitmap);
      this.promoteFallbackIfUseful();
      this.primaryWcs = wcs;
      this.host.onCutout("primary", wcs, bitmap);
      this.status = "ready";
      this.error = null;
      this.emit();
      this.host.requestRender();
    } catch (e) {
      if (myGen !== this.gen) return;
      if ((e as Error).name === "AbortError") return;
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      this.status = offline ? "offline" : "error";
      this.error = offline ? null : (e as Error).message || "Network error";
      this.emit();
    }
  }

  private async fetchImageBlob(url: string, signal: AbortSignal): Promise<Blob> {
    // 1. Direct CORS fetch (CDS Alasky sends access-control-allow-origin: *)
    try {
      const res = await fetch(url, { mode: "cors", credentials: "omit", signal });
      if (res.ok) return await res.blob();
      if (res.status === 429) throw new Error("CDS rate limit (429)");
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      // Fall through to /gis-proxy fallback
    }
    // 2. Fallback through game's /gis-proxy
    const proxyUrl = `${gisProxyBase()}/gis-proxy?url=${encodeURIComponent(url)}`;
    const res = await fetch(proxyUrl, { credentials: "omit", signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.blob();
  }

  private putCache(key: string, wcs: TanWcs, bitmap: ImageBitmap): void {
    const bytes = wcs.width * wcs.height * 4;
    const prev = this.cache.get(key);
    if (prev) {
      this.cacheBytes -= prev.bytes;
      prev.bitmap.close();
    }
    this.cache.set(key, { key, wcs, bitmap, bytes, usedAt: performance.now() });
    this.cacheBytes += bytes;
    // Evict LRU entries until under budget (never evict active primary or fallback)
    while (this.cacheBytes > MAX_CACHE_BYTES && this.cache.size > 2) {
      let oldest: CacheEntry | null = null;
      for (const e of this.cache.values()) {
        if (e.wcs === this.primaryWcs || e.wcs === this.fallbackWcs) continue;
        if (!oldest || e.usedAt < oldest.usedAt) oldest = e;
      }
      if (!oldest) break;
      this.cache.delete(oldest.key);
      this.cacheBytes -= oldest.bytes;
      oldest.bitmap.close();
    }
  }

  destroy(): void {
    this.cancelPending();
    for (const e of this.cache.values()) e.bitmap.close();
    this.cache.clear();
    this.cacheBytes = 0;
  }
}
