import type { WishlistEntry } from '@bgc/core';

/**
 * The header of the wishlist's "On the way" section — the one line somebody
 * sees while the section is shut, which is how it starts.
 *
 * *"In the board game site the pre-orders don't go to the wishlist for marking
 * as arrived, like the books do."* — the owner, 2026-11-03. Measured that day:
 * 123 preordered rows (132 units) across 27 pledges, against 25 wanted rows. So
 * the section starts shut and this line is the whole of it until tapped; it has
 * to say how much is behind it.
 *
 * Counts **rows**, because rows are what is underneath and what each pledge's
 * own header counts, so the headers add up to this one.
 */
export function onTheWayHeading(entries: readonly WishlistEntry[]): string {
  return `On the way · ${entries.length}`;
}
