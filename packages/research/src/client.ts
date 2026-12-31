import Anthropic from '@anthropic-ai/sdk';

/**
 * Shared Claude plumbing.
 *
 * Every call here costs real money, so the rules are the same throughout:
 * the model is asked for structured output (no parsing, no retry-on-bad-JSON),
 * effort is chosen per call rather than defaulted high, and the system prompt
 * is cached because it is identical across every game.
 */

export const RESEARCH_MODEL = 'claude-opus-5';

export class ResearchError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function createClient(apiKey: string | undefined): Anthropic {
  if (!apiKey) {
    throw new ResearchError(
      'No Anthropic API key configured. Set ANTHROPIC_API_KEY (see docs/SETUP.md).',
      503,
    );
  }
  return new Anthropic({ apiKey });
}

/** Rough cost estimate in cents, for showing before a run rather than after. */
export function estimateCents(inputTokens: number, outputTokens: number): number {
  // claude-opus-5: $5 / MTok in, $25 / MTok out.
  return (inputTokens / 1_000_000) * 500 + (outputTokens / 1_000_000) * 2500;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  estimatedCents: number;
}

export function usageOf(message: {
  usage?: { input_tokens?: number; output_tokens?: number };
}): Usage {
  const inputTokens = message.usage?.input_tokens ?? 0;
  const outputTokens = message.usage?.output_tokens ?? 0;
  return { inputTokens, outputTokens, estimatedCents: estimateCents(inputTokens, outputTokens) };
}

/**
 * Refuse a turn that stopped at the search loop's iteration cap.
 *
 * 🔴 **`pause_turn` produces no final text block**, so the very next thing —
 * `parseStructured` — throws *"Claude returned no text to parse."* That is a
 * sentence about a parser, reaching somebody who asked a question and waited up
 * to two minutes for the answer. It is also wrong: nothing is malformed, the
 * model simply ran out of searches.
 *
 * ⚠️ **One implementation, because the missing copy IS the finding.** `runTier`
 * and `enrichItem` each guarded this and `identifyBarcode` did not — so the
 * most expensive rung in the ladder, two minutes and a web-search fee, was the
 * one that answered with a parser error. 2026-08 audit, finding 20. A fourth
 * call site now cannot get the sentinel string wrong; it can only forget to
 * call this, which is a visible omission rather than an invisible one.
 *
 * `refusal` is per-surface on purpose: "re-run this tier" and "type the game
 * name instead" are different advice, and advice that does not fit the screen
 * it appears on is noise.
 */
export function assertSearchBudgetLeft(
  message: { stop_reason?: string | null },
  refusal: string,
): void {
  if (message.stop_reason === 'pause_turn') {
    // 502, not 500: an upstream limit was reached, nothing here is broken, and
    // the same request may well succeed on a second try.
    throw new ResearchError(refusal, 502);
  }
}

/** One sentence for the person; which of the four it was goes to the log. */
function unreadable(why: string, status = 502): ResearchError {
  console.warn(`research: unusable answer: ${why}`);
  return new ResearchError("Couldn't read it. Try again.", status);
}

/**
 * Pull the JSON payload out of a structured-outputs response.
 *
 * Checks stop_reason first: a refusal or a truncation both produce content that
 * looks parseable-ish and isn't, and silently returning half a result is worse
 * than failing.
 */
export function parseStructured<T>(message: {
  stop_reason?: string | null;
  stop_details?: { category?: string | null } | null;
  content: { type: string; text?: string }[];
}): T {
  if (message.stop_reason === 'refusal') {
    throw unreadable(`refused (${message.stop_details?.category ?? 'no category'})`, 422);
  }
  if (message.stop_reason === 'max_tokens') {
    throw unreadable('cut off at max_tokens');
  }

  const text = message.content.find((b) => b.type === 'text')?.text;
  if (!text) throw unreadable('no text block');

  try {
    return JSON.parse(text) as T;
  } catch {
    throw unreadable('text was not valid JSON');
  }
}
