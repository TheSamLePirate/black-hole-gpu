/** Opt-in bounded diagnostic recorder. Accepted traffic time, one sample per aircraft per second. */
export class TrafficAudit {
  enabled = false;
  dropped = 0;
  private seen = new Map<string, number>();
  private frames: unknown[] = [];
  toggle(enabled: boolean) {
    this.enabled = enabled;
    this.seen.clear();
    this.frames = [];
    this.dropped = 0;
  }
  wants(id: string, time: number) {
    if (!this.enabled) return false;
    const bucket = Math.floor(time);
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
    return { enabled: this.enabled, rateHz: 1, dropped: this.dropped, frames: this.frames.splice(0) };
  }
}
export const trafficAudit = new TrafficAudit();
