import { EC130 } from "./ec130";
import { H145 } from "./h145";
import type { HeliId, HeliMachine } from "./machine";

/** The helicopters' sheets, by their id. */
export const MACHINES: Record<HeliId, HeliMachine> = { h145: H145, ec130: EC130 };
