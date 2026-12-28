// What the worker that moves the on-board computer's disk says to the page (kernel-module.ts → disk.ts).
export const DISK_WORKER = "kerr-obc-disk";
export type DiskWorkerSays =
  | { kind: "log"; text: string }
  | { kind: "progress"; done: number; total: number }
  | { kind: "moved"; uid: string; bytes: number }
  | { kind: "failed"; error: string; name: string };
