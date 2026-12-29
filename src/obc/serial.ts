// The player's own panel on the on-board computer: a real serial port (an Arduino, an ESP32, a home cockpit) given to the guest as
// /dev/ttyACM0 (docs/PLAN-LINUX-OBC.md, lot OBC-26). Off by default. Only the player opens it: a click on « Connect a panel » in the
// machine's manager, then the browser's own chooser, one port at a time — never the guest, TARS, Crew, a room nor `__bh`: nothing here is
// given to any of them (tests/obc-serial.test.ts). It ends with the machine: a stop, a suspend, the port unplugged.
import type { KernelModule } from "./load-kernel";

type Backend = ReturnType<KernelModule["webSerialBackend"]>;
type Port = Parameters<KernelModule["webSerialBackend"]>[0];
/** the part of unkernel's `vm.serial` used */
export interface SerialSlots {
  attach(backend: Backend, slot?: number): number;
  detach(slot: number): Promise<void>;
  state(slot: number): { attached: boolean; info?: { label?: string }; phase: string; error?: string; bytesIn: number; bytesOut: number };
}
/** the page's: its chooser, whether a gesture of the player's is under way */
export interface SerialPage {
  requestPort: (() => Promise<Port>) | null;
  gesture(): boolean;
}
export interface SerialState {
  /** this browser can (Chrome and Edge on a computer) */
  supported: boolean;
  connected: boolean;
  label: string | null;
  /** a program of the guest holds it open */
  open: boolean;
  bytesIn: number;
  bytesOut: number;
  error: string | null;
}

const SLOT = 0;
export const SERIAL_PORTS = 1;

export const pageSerial = (): SerialPage => {
  const n = (typeof navigator === "undefined" ? {} : navigator) as {
    serial?: { requestPort(): Promise<Port> };
    userActivation?: { isActive: boolean };
  };
  return { requestPort: n.serial ? () => n.serial!.requestPort() : null, gesture: () => n.userActivation?.isActive === true };
};

export class PlayerSerial {
  constructor(
    private slots: () => SerialSlots | null,
    private backend: (port: Port) => Promise<Backend>,
    private page: SerialPage = pageSerial(),
  ) {}

  /** From the player's click alone: the browser asks him which port, then the guest has it. Never two at once. */
  async connect(): Promise<{ ok: boolean; msg: string }> {
    if (!this.page.requestPort) return { ok: false, msg: "This browser has no serial ports: Chrome or Edge on a computer" };
    if (!this.page.gesture()) return { ok: false, msg: "A serial port is connected by a click of the player's, nothing else" };
    if (!this.slots()) return { ok: false, msg: "Start the on-board computer first" };
    if (this.state().connected) return { ok: false, msg: "A panel is connected already" };
    let port: Port;
    try {
      port = await this.page.requestPort();
    } catch (e) {
      // (the chooser closed with nothing chosen)
      if ((e as Error)?.name === "NotFoundError") return { ok: false, msg: "No port chosen" };
      return { ok: false, msg: e instanceof Error ? e.message : String(e) };
    }
    // (one owner at a time: the port the game's own panel reads — src/pupitre/web-serial.ts — is not given to the guest)
    if ((port as { readable?: unknown }).readable)
      return { ok: false, msg: "This port is the game's panel: disconnect it in Settings › Controls first" };
    const b = await this.backend(port);
    // (the machine stopped while the chooser was open)
    const s = this.slots();
    if (!s) return { ok: false, msg: "Start the on-board computer first" };
    s.attach(b, SLOT);
    return { ok: true, msg: "Panel connected: /dev/ttyACM0" };
  }

  async disconnect(): Promise<void> {
    if (this.state().connected) await this.slots()?.detach(SLOT);
  }

  state(): SerialState {
    const s = this.slots()?.state(SLOT);
    return {
      supported: this.page.requestPort !== null,
      connected: s?.attached === true,
      label: s?.attached ? (s.info?.label ?? "serial port") : null,
      open: s?.phase === "open",
      bytesIn: s?.bytesIn ?? 0,
      bytesOut: s?.bytesOut ?? 0,
      error: s?.error ?? null,
    };
  }
}
