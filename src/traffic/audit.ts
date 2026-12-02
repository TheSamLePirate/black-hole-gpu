/** Opt-in bounded diagnostic recorder. Accepted traffic time, `rateHz` samples per aircraft per second (1 by default; the e2e replay's
 *  traffic layers ask 2 — tests/flight/lib/sampler.ts). */
export class TrafficAudit {
  enabled = false;
  rateHz = 1;
  dropped = 0;
  private seen = new Map<string, number>();
  private frames: unknown[] = [];
  toggle(enabled: boolean, rateHz = 1) {
    this.enabled = enabled;
    this.rateHz = Math.min(Math.max(rateHz, 0.2), 10);
    this.seen.clear();
    this.frames = [];
    this.dropped = 0;
  }
  wants(id: string, time: number) {
    if (!this.enabled) return false;
    const bucket = Math.floor(time * this.rateHz);
    if (this.seen.get(id) === bucket) return false;
    this.seen.set(id, bucket);
    if (this.seen.size > 4096) this.seen.delete(this.seen.keys().next().value!);
    return true;
  }
  publish(frame: unknown) {
    if (this.frames.length >= 4096) {
      this.frames.shift();
      this.dropped++;
    }
    this.frames.push(frame);
  }
  drain() {
    return { enabled: this.enabled, rateHz: this.rateHz, dropped: this.dropped, frames: this.frames.splice(0) };
  }
}
export const trafficAudit = new TrafficAudit();
