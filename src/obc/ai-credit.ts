// What the on-board computer's programs may spend of the player's OpenRouter credit (Sam, 28 Dec 2026): `ai` and `tars` of the shell are
// asked by whatever runs in the guest, with the player's key. The ceiling is TARS's own (settings.tarsBudget, src/ai/budget.ts) and so is
// the count: his initiatives, his answers and these programs share one hour. A call sets aside the most it can cost before it leaves —
// two programs at once never pass on the same cents —, then pays what it did cost. A model whose price is not known is refused, not free.
// A guest that brings its own key spends its own money: not counted here (host-commands.ts).

import type { Budget } from "../ai/budget";
import { AGENT_MODELS } from "../ai/openrouter";
import { t, tf } from "../i18n";

/** the most a program's answer is written with, and the least worth asking for [tokens] */
export const ANSWER_MAX = 4096;
export const ANSWER_MIN = 256;
/** the turn's own wrapping, over the messages' words [tokens] */
const WRAP = 200;
const HOUR_MS = 3_600_000;

export interface CreditCall {
  /** the answer's length asked of the model: what the hour has left pays for it */
  maxTokens: number;
  /** the call over: what it cost [USD]; null, not known (cut, no figure given) — the whole of what was set aside is counted */
  close(usd: number | null): void;
}

export interface GuestCredit {
  /** what the hour has left [USD], every call counted */
  left(): number;
  /** a call to a model, its messages' size in bytes (a token is a byte at least): how to make it, or why not */
  open(model: string, bytes: number): CreditCall | { refused: string };
  /** the ceiling reached, in words for the terminal; the player told, once an hour */
  spentOut(): string;
}

export interface PlayerCreditDeps {
  budget: Budget;
  /** the ceiling an hour [USD]: the setting */
  perHour(): number;
  /** what TARS cost since the last look, put in the budget (main.ts) */
  sync(): void;
  /** a program's cost added to the session's: `sync` puts it in the budget */
  charge(usd: number): void;
  /** the player told */
  tell(text: string): void;
  now?(): number;
}

export class PlayerCredit implements GuestCredit {
  private toldAt = -Infinity;
  constructor(private d: PlayerCreditDeps) {}

  left(): number {
    this.d.sync();
    return this.d.budget.left();
  }

  spentOut(): string {
    const now = this.d.now?.() ?? Date.now();
    const why = tf(
      "The on-board computer's programs are refused the model: an answer may cost more than the {0} $ left of the hour's {1} $, shared with TARS. Raise TARS's budget per hour (Settings › TARS), or take a cheaper model: {2}",
      Math.max(0, this.left()).toFixed(3),
      this.d.perHour().toFixed(2),
      AGENT_MODELS[0]!.name,
    );
    if (now - this.toldAt >= HOUR_MS) {
      this.toldAt = now;
      this.d.tell(why);
    }
    return why;
  }

  open(model: string, bytes: number): CreditCall | { refused: string } {
    const price = AGENT_MODELS.find((m) => m.id === model);
    if (!price)
      return {
        refused: `${tf("The price of {0} is not known: refused with the player's key", model)}\n  ${t("Known:")} ${AGENT_MODELS.map((m) => m.id).join(", ")}`,
      };
    const input = ((bytes + WRAP) * price.inUsd) / 1e6;
    const maxTokens = Math.min(ANSWER_MAX, Math.floor(((this.left() - input) * 1e6) / price.outUsd));
    if (!(maxTokens >= ANSWER_MIN)) return { refused: this.spentOut() };
    const most = input + (maxTokens * price.outUsd) / 1e6;
    const release = this.d.budget.hold(most);
    let open = true;
    return {
      maxTokens,
      close: (usd) => {
        if (!open) return;
        open = false;
        release();
        this.d.charge(usd !== null && Number.isFinite(usd) && usd >= 0 ? usd : most);
        this.d.sync();
      },
    };
  }
}
