import { Hono } from 'hono';
import { FILL_FIELDS, isBlankDetail, type FillField, type Item } from '@bgc/core';
import { findItemByBggId } from '@bgc/db';
import type { AppBindings } from '../env.js';
import { secretEquals } from '../lib/secret-equals.js';

/**
 * The donor endpoint: what THIS catalog already knows about a game, for the
 * sibling instance's details lookup to copy instead of paying Claude to
 * rediscover it.
 *
 * Owner order 2026-12-08: *"make sure like the book libraries if i own a game
 * or jamie owns a game it attempts to fill details from the local library
 * first before pulling on any apis or worse claude"*. Main
 * (boardgames.heygabi.ai) and Jamie's (bamie-games.heygabi.ai) each carry this
 * route, and each names the OTHER as its `DONOR_URL`. The caller half is
 * `askDonor` in `lib/details-run.ts`.
 *
 * Mirrors `bookbuddy/library_catalog/apps/worker/src/routes/donor.ts` — the
 * same gate, the same read-only, detail-fields-only answer — minus everything
 * the books version needs to match a title (aliases, a shortlist for a judge).
 * Games have a far better key than a title: the BoardGameGeek id.
 *
 * ## The gate: 404 for everything that is not the one legitimate caller
 *
 * `X-Donor-Token` must equal `DONOR_TOKEN` (a secret, the SAME value on both
 * instances). Unset token, absent header, wrong value — all answer 404 with
 * the app's ordinary unmatched-`/api/*` body, indistinguishable from the route
 * not existing. The only legitimate caller is our own sibling holding the same
 * secret, so a mismatch is an attacker or a misconfiguration, and neither is
 * owed a hint that the door exists. The gate runs BEFORE any parameter is
 * read, so a bad request without the token is also just a 404.
 *
 * ⚠️ Mounted BEFORE `requireAuth` in `index.ts` (and after the rate limiter).
 * Behind the blanket it would answer 401 to every sibling ask, and the caller
 * would silently fall through to Claude forever — the failure this whole
 * feature exists to stop. `donor.test.ts` pins the mount order.
 *
 * ## Matching: the BGG id, exactly, and nothing else
 *
 * `item.bgg_id` carries a UNIQUE index (`idx_item_bgg`, migration 0001), so at
 * most one row can match and "prefer the base game when several match" cannot
 * arise. No name fallback: a donor that guesses writes another game's details
 * into someone's catalog with no person in the loop, and a caller with no BGG
 * id never asks (see `askDonor`).
 *
 * ## The answer: recorded detail values ONLY
 *
 * `FILL_FIELDS` columns that hold a non-blank value — publisher, publisher
 * site, year, player counts, playing time, description. Never copies, owners,
 * users, plays, ratings, locations, ids or names. The STORED column only: a
 * value a child row inherits from its parent at read time is not this row's
 * fact and is not offered. A miss is still `200 {matched:false}`, so the caller
 * can tell "donor reachable, no answer" from "donor down".
 */

/** The donated values, keyed by `FILL_FIELDS`. Only filled ones are present. */
export type DonorDetails = Partial<Record<FillField, string | number>>;

/** What one donor ask says. Shared with the caller in `lib/details-run.ts`. */
export interface DonorDetailsReply {
  matched: boolean;
  details: DonorDetails;
}

/**
 * The filled detail values of one item, in `FILL_FIELDS` order. Pure and
 * exported: this is the donor's whole editorial policy — what it will and will
 * not hand out — so it is pinned by tests directly. ⚠️ Default-deny: the
 * allowed fields are an explicit list, never "the row minus exclusions".
 */
export function donorDetailsFor(item: Pick<Item, FillField>): DonorDetails {
  const details: DonorDetails = {};
  for (const field of FILL_FIELDS) {
    const value = item[field];
    if (value == null || isBlankDetail(value)) continue;
    details[field] = value;
  }
  return details;
}

export const donorRoutes = new Hono<AppBindings>()
  .use('*', async (c, next) => {
    const expected = c.env.DONOR_TOKEN;
    const presented = c.req.header('X-Donor-Token') ?? '';
    // One answer for every way of being wrong — see the header. The body
    // matches the app's ordinary unmatched-/api/* shape on purpose.
    if (!expected || !presented || !secretEquals(presented, expected)) {
      return c.json({ error: 'not_found', path: c.req.path }, 404);
    }
    await next();
  })

  .get('/details', async (c) => {
    const raw = (c.req.query('bggId') ?? '').trim();
    const bggId = /^\d{1,10}$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isSafeInteger(bggId) || bggId <= 0) {
      // The caller is our own sibling, so a 400 here means a bug there — say
      // so plainly rather than answering matched:false and hiding it.
      return c.json({ error: 'bad_request', detail: 'bggId must be a positive integer' }, 400);
    }

    const item = await findItemByBggId(c.env.DB, bggId);
    if (!item) return c.json({ matched: false, details: {} } satisfies DonorDetailsReply, 200);
    return c.json({ matched: true, details: donorDetailsFor(item) } satisfies DonorDetailsReply, 200);
  });
