import type { HostCommandContext } from "unkernel/web";
import type { GuestCredit } from "../../src/obc/ai-credit";
import type { ObcHostAdapter } from "../../src/obc/bridge";
import { createObcHostCommands, type FetchLike } from "../../src/obc/host-commands";

/** What a program sent to the model's service. */
export interface Asked {
  model: string;
  max_tokens?: number;
  key: string;
}

/** The shell's `ai` and `tars` of the on-board computer, their real code (src/obc/host-commands.ts), the model's service given. */
export function obcShell(credit: GuestCredit | undefined, reply: (q: Asked, init?: RequestInit) => Response | Promise<Response>) {
  const fetchFn: FetchLike = async (_u, init) => {
    const b = JSON.parse(String(init?.body)) as { model: string; max_tokens?: number };
    return reply({ ...b, key: new Headers(init?.headers).get("authorization") ?? "" }, init);
  };
  const cmds = createObcHostCommands({ adapter: { credit } as unknown as ObcHostAdapter, fetchFn } as never);
  return async (name: "ai" | "tars", args: string[], env: Record<string, string> = {}, signal = new AbortController().signal) => {
    let out = "";
    let err = "";
    const dec = new TextDecoder();
    const pipe = (sink: (s: string) => void) =>
      new WritableStream<Uint8Array | string>({ write: (c) => sink(typeof c === "string" ? c : dec.decode(c)) });
    const code = await cmds[name]!({
      ...{ name, args, env, cwd: "/", pid: 1, uid: 0, gid: 0, cols: 80, rows: 24, signal },
      isTTY: { stdin: true, stdout: true, stderr: true },
      stdin: new ReadableStream({ start: (c) => c.close() }),
      stdout: pipe((s) => (out += s)),
      stderr: pipe((s) => (err += s)),
    } as unknown as HostCommandContext);
    return { code, out, err };
  };
}
