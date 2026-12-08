// The causes the real-code explorer finds and that are not fixed yet (docs/PLAN-VERIFICATION-REELLE.md). A ratchet: a new cause
// fails the test; a cause fixed must be taken out of this list (the test fails until it is). `depth`: the exploration depth at
// which it is first reached (the test runs at EXPLORE_DEPTH, 2 by default).
//
// History: V1 (8 Dec 2026) found 51 causes in three families — orbit/hold/break/recover never clearing the others nor cleared by
// them; the formation on an aircraft setting its shadowing intercept over a refuelling or an approach; the abandoned jet's
// automations engaged after an ejection. V2 (8 Dec 2026, controller/guidance.ts: one arbiter, the last order wins, refused after
// ejection — decision D1 of Sam) fixed all 51; the list is empty and must stay so.
export const FLIGHT_BASELINE: readonly { cause: string; depth: number }[] = [];
