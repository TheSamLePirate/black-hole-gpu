// The unkernel release the on-board computer runs (docs/PLAN-LINUX-OBC.md): the exact version pinned in package.json, whose images
// assets/obc/distros.json pins too (scripts/obc-distro.ts, tests/obc-distro-pin.test.ts). Its name is in its files' addresses: a new
// release is a new address, and an unchanged one comes from the browser's cache.
import index from "../../assets/obc/distros.json";

export const UNKERNEL_RELEASE = "0.3.0-261211-8c60aa6";
/** the Linux it is built from (the release's page.json) */
export const UNKERNEL_LINUX = "7.3.8";

/** Alpine's image of this release: what tells the site's files from another release's (distro-url.ts sameRelease) */
export const ALPINE_SHA = index.distros.find((d) => d.name === "alpine")!.sha256;

/** the kernel's size [bytes] (tests/obc-crew.test.ts holds it to the package's) */
export const KERNEL_SIZE = 13_346_400;

/** The pinned size of a distro's image [bytes]; null: not one of ours. */
export const distroSize = (name: string): number | null => index.distros.find((d) => d.name === name)?.size ?? null;
