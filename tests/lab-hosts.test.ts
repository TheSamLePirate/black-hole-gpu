import { expect, test } from "bun:test";
import { HOSTS, labHost, retired } from "../scripts/lib/lab-hosts";

// A machine gone from the lab is refused by its name, never taken for a Mac at the default folders (Sam, 31 Dec 2026: louis-pc still shown and polled
// five days after it had left).
test("a machine gone from the lab: said, with its date; those of the lab and an unknown Mac: asked", () => {
  expect(retired("louis-pc")).toContain("25 December 2026");
  expect(retired("kerr-pc")).toContain("16 December 2026");
  for (const h of HOSTS) expect(retired(h.name)).toBeNull();
  expect(retired(undefined)).toBeNull();
  expect(labHost("another-mac")).toMatchObject({ name: "another-mac", os: "mac" });
});

test("each command given one: ended at once, code 2, the reason in one line", async () => {
  const runs = await Promise.all(
    [
      ["scripts/remote.ts", "--host", "louis-pc", "status"],
      ["scripts/lab-monitor.ts", "--host", "louis-pc"],
      ["scripts/thermal.ts", "--host", "louis-pc"],
    ].map(async (a) => {
      const p = Bun.spawn(["bun", ...a], { cwd: `${import.meta.dir}/..`, stdout: "pipe", stderr: "pipe" });
      return { code: await p.exited, err: (await new Response(p.stderr).text()).trim() };
    }),
  );
  for (const r of runs) {
    expect(r.code).toBe(2);
    expect(r.err.split("\n")).toHaveLength(1);
    expect(r.err).toContain("left the lab");
  }
});
