// The on-board computer's modules fetched the first time it is opened (kernel-module.ts, built as obc/kernel.js; term-module.ts, as
// obc/term.js): the game's bundle holds this loader alone, as the network's (src/net/load.ts).
import { UNKERNEL_RELEASE } from "./release";

export type KernelModule = typeof import("./kernel-module");
export type TermModule = typeof import("./term-module");

const urlOf = (name: "kernel" | "term") => new URL(`obc/${name}.js?v=${UNKERNEL_RELEASE}`, location.href).href;

/** A module fetched once; a failed fetch is asked again at the next call. */
function once<T>(url: () => string): { load(): Promise<T>; asked(): boolean } {
  let mod: Promise<T> | null = null;
  return {
    asked: () => mod !== null,
    load() {
      mod ??= (import(/* @vite-ignore */ url()) as Promise<T>).catch((e) => {
        mod = null;
        throw e;
      });
      return mod;
    },
  };
}

/** The kernel module's address, its unkernel release in it. */
export const kernelModuleUrl = () => urlOf("kernel");
const kernel = once<KernelModule>(kernelModuleUrl);
const term = once<TermModule>(() => urlOf("term"));

export const kernelLoaded = () => kernel.asked();
export const loadKernelModule = (): Promise<KernelModule> => kernel.load();
export const loadTermModule = (): Promise<TermModule> => term.load();
