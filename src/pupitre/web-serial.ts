// The real board on the browser's serial port (docs/PLAN-PUPITRE-CPX.md). Off by default, and only the player opens it: his click, then the
// browser's own chooser. A port he has allowed once may be taken up again by itself, his setting on; nothing else reaches it — no guest
// program, TARS, Crew nor room. One owner at a time: a port the Linux computer holds (src/obc/serial.ts) is refused here, and the reverse.
import type { PanelPort } from "./link";

/** Adafruit's USB vendor number: the chooser shows its boards alone */
export const ADAFRUIT = 0x239a;
export const BAUD = 115_200;

export interface SerialPortLike {
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
  open(o: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  getInfo?(): { usbVendorId?: number; usbProductId?: number };
}
export interface SerialLike {
  requestPort(o?: { filters?: { usbVendorId: number }[] }): Promise<SerialPortLike>;
  getPorts(): Promise<SerialPortLike[]>;
  addEventListener?(type: "connect" | "disconnect", f: () => void): void;
}
export const pageSerial = (): SerialLike | null =>
  typeof navigator === "undefined" ? null : ((navigator as unknown as { serial?: SerialLike }).serial ?? null);

/** a port someone reads already: the other owner, on this page */
export const taken = (p: Pick<SerialPortLike, "readable">) => p.readable !== null;
export const IN_USE = "This port is in use: disconnect the panel from the on-board computer first";

const TEXT = new TextEncoder();

/** A port opened: its bytes to `heard`, `gone` once when it ends — unplugged, closed, in error. */
export async function openPort(
  port: SerialPortLike,
  heard: (b: Uint8Array) => void,
  gone: (why: string | null) => void,
): Promise<PanelPort> {
  if (taken(port)) throw new Error(IN_USE);
  await port.open({ baudRate: BAUD });
  const reader = port.readable!.getReader();
  const writer = port.writable!.getWriter();
  let over = false;
  let busy = 0;
  const end = async (why: string | null) => {
    if (over) return;
    over = true;
    gone(why);
    await reader.cancel().catch(() => {});
    try {
      reader.releaseLock();
      writer.releaseLock();
    } catch {
      // (a write still waiting on a dead port keeps its lock: the port is gone anyway)
    }
    await port.close().catch(() => {});
  };
  void (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value && !over) heard(value);
      }
      await end(null);
    } catch (e) {
      await end(e instanceof Error ? e.message : String(e));
    }
  })();
  return {
    label: "Circuit Playground",
    send(text) {
      // (what does not go out at once is dropped: a colour late is a colour false)
      if (over || busy > 1) return false;
      busy++;
      writer.write(TEXT.encode(text)).then(
        () => void busy--,
        (e) => void end(e instanceof Error ? e.message : String(e)),
      );
      return true;
    },
    async close() {
      // (the last line, the good-bye, goes first)
      await Promise.race([writer.ready.catch(() => {}), new Promise((r) => setTimeout(r, 100))]);
      await end(null);
    },
  };
}
