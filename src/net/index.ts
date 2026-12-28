// The network's module, built on its own as net.js (server.ts, scripts/build-pages.ts) and loaded only when
// the player asks for the network (src/net/load.ts): the solo game neither downloads nor runs a line of it.

// (built on its own, this module has its own copy of proto.ts, which writes and reads the page's samples: the crafts' own blocks given to
// that copy too — without them a page saw no helicopter's load, no Shuttle's bay, no light; 28 Dec 2026, e2e net-heli)
import "./visuals";

export { NetClient, type NetIdentity, type NetOptions, type NetStatus, type Room } from "./client";
export { NetClock } from "./clock";
export * as proto from "./proto";
export { RemoteRegistry, RemoteTrack, type CraftState } from "./remote";
export { parseLab, type LabSettings } from "./transport";
export { qr, qrSvg } from "./qr";
