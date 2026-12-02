// The sensor point of interest shared (docs/PLAN-GUERRE-AAA.md W14f — the F-35's SPI over its datalink, Sam: « la vidéo de l'EOTS envoyée
// aux autres membres de l'équipe »): not a video — each jet looks with its own sensor —, the point one designates: our EOTS's point
// tracked, else the target selected or locked on our picture. Shared, it reaches the room's players (the room's `spi` event); theirs reach
// us; each shown on the TSD, the ATK, TEAM; the EOTS slaved to the last one heard (its SPI key). One owner: these fields.

import type { CameraController } from "../controls";
import { frameNow } from "../frameclock";
import { tr } from "../i18n";

/** A point shared: where (WGS84, its height over the sea for the EOTS's point, the ellipsoid's for a track — the EOTS takes either), what,
 *  by whom, when [ms, the flight's clock — frameclock.ts]. */
export interface Spi {
  lat: number;
  lon: number;
  h: number;
  name: string;
  by: string;
  at: number;
}
export type SpiWire = Pick<Spi, "lat" | "lon" | "h" | "name">;

declare module "../controls" {
  interface CameraController {
    /** (W14f) the SPIs heard from the room, by slot; ours as last shared */
    spiIn?: Map<number, Spi>;
    spiOut?: Spi | null;
    /** (W14f) how ours reaches the room (ui/netsession.ts) */
    spiSink?: ((s: SpiWire | null) => void) | null;
    spiOwn: typeof spiOwn;
    spiShare: typeof spiShare;
    spiHeard: typeof spiHeard;
    spiLast: typeof spiLast;
  }
}

/** Our SPI now: the EOTS's point, else the selection, else the lock (null: none). */
function spiOwn(this: CameraController): SpiWire | null {
  const p = this.eotsPoint;
  if (p) return { lat: p.lat, lon: p.lon, h: p.h, name: "EOTS PT" };
  const id = this.pictureSelected ?? this.radar.lock;
  const T = id ? this.picture?.byId.get(id) : undefined;
  return T ? { lat: T.lat, lon: T.lon, h: T.h, name: T.name } : null;
}

/** Ours shared with the team (`clear`: let go). What to say. */
function spiShare(this: CameraController, clear = false): string {
  if (clear) {
    this.spiOut = null;
    this.spiSink?.(null);
    return tr({ fr: "SPI retiré", en: "SPI cleared" });
  }
  const s = this.spiOwn();
  if (!s) return tr({ fr: "SPI : désignez un point (EOTS) ou une cible", en: "SPI: designate a point (EOTS) or a target" });
  this.spiOut = { ...s, by: tr({ fr: "moi", en: "me" }), at: frameNow() };
  this.spiSink?.(s);
  return tr({ fr: `SPI partagé : ${s.name}`, en: `SPI shared: ${s.name}` });
}

/** A player's SPI heard (null: let go). What to say. */
function spiHeard(this: CameraController, s: SpiWire | null, from: { name: string; slot: number }): string {
  const M = (this.spiIn ??= new Map());
  if (!s) {
    M.delete(from.slot);
    return tr({ fr: `${from.name} : SPI retiré`, en: `${from.name}: SPI cleared` });
  }
  M.set(from.slot, { ...s, by: from.name, at: frameNow() });
  return tr({ fr: `${from.name} : SPI, ${s.name}`, en: `${from.name}: SPI, ${s.name}` });
}

/** The last SPI heard (the EOTS's to slave to), null: none. */
function spiLast(this: CameraController): Spi | null {
  let best: Spi | null = null;
  for (const s of this.spiIn?.values() ?? []) if (!best || s.at > best.at) best = s;
  return best;
}

export function installSpi(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { spiOwn, spiShare, spiHeard, spiLast });
}
