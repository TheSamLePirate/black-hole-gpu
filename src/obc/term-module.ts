// The on-board computer's terminal (xterm), built on its own as obc/term.js and fetched when its console opens (load-kernel.ts): apart
// from the kernel's module, which also runs as a worker, where the terminal's code — it wants a document — cannot load.
export { FitAddon } from "@xterm/addon-fit";
export { ImageAddon } from "@xterm/addon-image";
export { Terminal } from "@xterm/xterm";
