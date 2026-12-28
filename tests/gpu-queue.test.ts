import { expect, test } from "bun:test";
import { firstWaiting, type Waiting } from "../scripts/lib/gpu-queue";

const job = (id: string, created: number, o: Partial<Waiting> = {}): Waiting => ({ id, created, gpu: true, state: "queued", pid: 1, ...o });

test("the lab machine's GPU goes to the job sent first", () => {
  const jobs = [job("obc", 20), job("crew-j", 30), job("crew-a", 10, { state: "running" }), job("net", 5, { state: "done" })];
  expect(firstWaiting(jobs, () => true)).toBe("obc");
  // (whatever the folder's order)
  expect(firstWaiting(jobs.toReversed(), () => true)).toBe("obc");
  expect(firstWaiting([job("b", 20), job("a", 20)], () => true)).toBe("a");
});

test("a job that cannot run holds nobody back: its worker dead or not begun, no GPU asked", () => {
  const jobs = [job("dead", 1, { pid: 9 }), job("sent", 2, { pid: undefined }), job("cpu", 3, { gpu: false }), job("ours", 4)];
  expect(firstWaiting(jobs, (pid) => pid !== 9)).toBe("ours");
  expect(firstWaiting([], () => true)).toBeNull();
});
