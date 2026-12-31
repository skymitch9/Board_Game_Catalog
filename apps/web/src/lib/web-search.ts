import { ENRICH_CENTS_EACH } from '@bgc/core';

/**
 * What every screen that starts a paid web search says about it.
 *
 * Shown only while a search this page started is still running (owner decision
 * 18, 2026-12-31). The server keeps working for about thirty seconds after a
 * page closes and roughly half of these searches need longer, so a closed page
 * can lose an answer that has been paid for. The game page used to say the
 * opposite.
 */
export const KEEP_PAGE_OPEN = 'Keep this page open until it finishes.';

function formatCents(cents: number): string {
  return cents < 100 ? `${Math.round(cents)}¢` : `$${(cents / 100).toFixed(2)}`;
}

/** "2–6¢", "80¢–$2.40", "$2.00–$6.00" — for the face of a paid button. */
export function priceRange(
  count = 1,
  each: { low: number; high: number } = ENRICH_CENTS_EACH,
): string {
  const low = count * each.low;
  const high = count * each.high;
  if (high < 100) return `${Math.round(low)}–${formatCents(high)}`;
  return `${formatCents(low)}–${formatCents(high)}`;
}

export { formatCents };

/**
 * A failure reason saved by the server, fit to show a person.
 *
 * Our own sentences pass through. Anything that came from an upstream service
 * (a status number, a JSON body, a key's name) is replaced: older rows hold
 * those word for word, and they still have to read as English.
 */
export function savedFailure(message: string | null | undefined, fallback: string): string {
  if (!message) return fallback;
  if (/api[_ ]key|authentication_error|^40[13]\b/i.test(message)) {
    return 'Switched off right now. Tell the owner.';
  }
  if (/[{}]|^\d{3}\b|\b(JSON|Claude|Anthropic|undefined|fetch)\b/i.test(message)) return fallback;
  return message;
}
