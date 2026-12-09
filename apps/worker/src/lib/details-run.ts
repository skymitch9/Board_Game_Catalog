/**
 * "Fill in missing details" — one game, one Claude call, one run row.
 *
 * ## Where this work runs, and the mistake that is worth not repeating
 *
 * Three designs, in order:
 *
 * 1. **Awaited inside the request.** Correct, but nothing held the answer: a
 *    connection dropping mid-call paid for the search and lost it.
 * 2. **Handed to `executionCtx.waitUntil`.** This is the one that broke. A
 *    `waitUntil` task is only allowed to run for about thirty seconds *after
 *    the response is returned*, and the route returns in 0.25s — so the whole
 *    lookup was living on that budget. Measured, a lookup takes **17 to 73
 *    seconds**. Roughly half of them were cancelled, and the cancellation is
 *    silent: no exception, nothing reaches the `catch`, and the row stays
 *    `running` for ever. Production said so plainly in `wrangler tail` —
 *
 *      (warn) waitUntil() tasks did not complete within the allowed time
 *      after invocation end and have been cancelled.
 *
 *    — while `research_run` id 3 sat at `running` for eleven hours. Two of the
 *    three trial runs died this way, which is why the bulk fill was never run.
 * 3. **Awaited inside the request *and* registered with `waitUntil`.** What it
 *    does now. Awaiting means the invocation has not ended, so the thirty-second
 *    budget never starts and a 70-second lookup is fine; registering the same
 *    promise with `waitUntil` means that if the caller *does* vanish, the work
 *    still gets that budget to finish and write itself down instead of being
 *    dropped on the floor. The failure of (1) and the failure of (2) are covered
 *    by the same promise.
 *
 * Three things now guarantee a run cannot go quiet, and they are deliberately
 * layered because each catches what the one before it cannot:
 *
 * | Guard | Catches |
 * |---|---|
 * | `ENRICH_TIMEOUT_MS` aborts the Claude call | a lookup that runs away — it throws, so it is recorded |
 * | the `catch` below | anything thrown, from anywhere |
 * | `closeStaleDetailsRuns` on read | the invocation being killed outright, when no code of ours gets to run at all |
 *
 * ## Subrequest arithmetic
 *
 * A Worker gets 50 subrequests per invocation and every D1 call counts
 * alongside every fetch. Exceeding it *terminates* the invocation rather than
 * throwing — which is what killed shelf enrichment and left jobs looking busy
 * for twenty minutes. One details run costs:
 *
 * | Step | Subrequests |
 * |---|---|
 * | read the item | 1 |
 * | the donor ask — one fetch to `DONOR_URL` (only when configured and the item has a BGG id) | 0–1 |
 * | the Claude call (one stream; server-side search runs on Anthropic's side) — skipped when the donor answered every gap | 0–2 |
 * | `updateItem` — read, write, read back — ONCE, donor and Claude values merged | 3 |
 * | finish the run | 1 |
 * | **total** | **~9** |
 *
 * ⚠️ The donor's values and Claude's are written in ONE `updateItem`, on every
 * path (done, not-found, and the error path's donor-only write). Writing them
 * separately would make the donor cost +4 rather than +1, and the sweep's
 * budget in `details-sweep.ts` (`SUBREQUESTS_PER_ITEM`) counts +1.
 *
 * ## The donor is asked first (owner order 2026-12-08)
 *
 * *"if i own a game or jamie owns a game it attempts to fill details from the
 * local library first before pulling on any apis or worse claude"*. When
 * `DONOR_URL` and `DONOR_TOKEN` are both set and the item has a BGG id, the
 * sibling instance's `/api/donor/details` (see `routes/donor.ts`) is asked
 * first, with a short timeout, and it can stand in for Claude entirely:
 *
 * - **Its values go through `fieldsToFill`** — gaps only, refused fields
 *   refused — exactly as Claude's do. A value someone typed here still wins.
 * - **Donor fills every gap → no Claude call**: the run finishes `done` with
 *   zero tokens and a sentence naming where the values came from.
 * - **Donor fills some → Claude is asked as today**, and its answer is applied
 *   against the donor-patched row, so a donor value is never overwritten by a
 *   model's.
 * - **Donor down, slow, unmatched, 404 (token mismatch) or garbled → the Claude
 *   path exactly as before.** `askDonor` never throws.
 *
 * One item per invocation, so this is comfortably inside the ceiling and there
 * is nothing to chunk. **If a "fill in these ten" path is ever added, it must
 * not share an invocation**: ten of these is ~80, past the cap, and the failure
 * would be silent. The queue page drives the list one game at a time from the
 * browser for that reason — and now that each POST waits for its own answer,
 * that page *is* the bulk mechanism.
 */

import {
  FILLED_FIELD_LABEL,
  FILL_FIELDS,
  detailGaps,
  fillableFieldsFor,
  isBlankDetail,
  type DetailsRun,
  type Item,
} from '@bgc/core';
import {
  activeDetailsRun,
  closeStaleDetailsRuns,
  createRun,
  detailsRunInputs,
  finishRun,
  getItem,
  updateItem,
  type ResearchRun,
} from '@bgc/db';
import {
  RESEARCH_MODEL,
  enrichItem,
  estimateCents,
  fieldsToFill,
  type EnrichedFields,
} from '@bgc/research';
import type { Env } from '../env.js';

/**
 * How long the donor gets. Short on purpose: it is one indexed D1 read on the
 * other side, so anything slower is an outage, and an outage must cost this
 * run seconds, not the Claude call's budget.
 */
export const DONOR_TIMEOUT_MS = 5_000;

/** Test seams. Production passes nothing and gets the real ones. */
export interface DetailsLookupDeps {
  enrich?: typeof enrichItem;
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
}

/** What one donor ask came back with, already validated. */
export type DonorAsk =
  | { ok: true; matched: boolean; found: EnrichedFields; host: string }
  | { ok: false; error: string };

const DONOR_TEXT_LIMIT: Record<'publisher' | 'publisherUrl' | 'description', number> = {
  publisher: 300,
  publisherUrl: 2048,
  description: 5000,
};

/**
 * The donor's `details` as `EnrichedFields`, every value type-checked.
 *
 * ⚠️ The donor is our own sibling holding the same secret, but its reply is
 * still input from the network: a wrong type here would be written straight
 * into a row with no person in the loop. Text must be a non-blank string under
 * a length cap (and the site must be http/https); numbers must be positive
 * integers. Anything else is dropped as if the donor had not offered it.
 * Exported so the policy is pinned by tests directly.
 */
export function donorFindings(details: unknown): EnrichedFields {
  const d = (details && typeof details === 'object' ? details : {}) as Record<string, unknown>;
  const text = (key: keyof typeof DONOR_TEXT_LIMIT): string | null => {
    const v = d[key];
    if (typeof v !== 'string') return null;
    const t = v.trim();
    if (!t || t.length > DONOR_TEXT_LIMIT[key]) return null;
    return t;
  };
  const int = (key: string): number | null => {
    const v = d[key];
    return typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v <= 100_000 ? v : null;
  };
  const url = text('publisherUrl');
  return {
    publisher: text('publisher'),
    publisherUrl: url && /^https?:\/\//i.test(url) ? url : null,
    yearPublished: int('yearPublished'),
    minPlayers: int('minPlayers'),
    maxPlayers: int('maxPlayers'),
    playtimeMin: int('playtimeMin'),
    description: text('description'),
    sourceUrl: null,
    notFound: false,
    note: null,
  };
}

/**
 * Ask the sibling catalog what it knows about this game. **Never throws.**
 *
 * Returns `null` — and makes NO request — when `DONOR_URL` or `DONOR_TOKEN` is
 * unset, or the item has no BGG id (the donor matches on that alone; see
 * `routes/donor.ts`). Otherwise `{ok:false}` for every way of failing (timeout,
 * network, non-2xx — a 404 is a token mismatch — or an unrecognised body), and
 * `{ok:true}` with validated values when the donor answered.
 */
export async function askDonor(
  env: Pick<Env, 'DONOR_URL' | 'DONOR_TOKEN'>,
  bggId: number | null | undefined,
  doFetch: (input: string, init?: RequestInit) => Promise<Response> = (input, init) =>
    fetch(input, init),
): Promise<DonorAsk | null> {
  if (!env.DONOR_URL || !env.DONOR_TOKEN || bggId == null || bggId <= 0) return null;
  try {
    const base = new URL(env.DONOR_URL);
    const url = new URL('/api/donor/details', base);
    url.searchParams.set('bggId', String(bggId));
    const res = await doFetch(url.toString(), {
      headers: { 'X-Donor-Token': env.DONOR_TOKEN },
      signal: AbortSignal.timeout(DONOR_TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, error: `donor answered ${res.status}` };
    const reply = (await res.json()) as { matched?: unknown; details?: unknown } | null;
    if (typeof reply?.matched !== 'boolean') {
      return { ok: false, error: 'donor answered an unrecognised shape' };
    }
    return {
      ok: true,
      matched: reply.matched,
      found: reply.matched ? donorFindings(reply.details) : donorFindings({}),
      host: base.host,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * What a lookup would still want after the donor's values, i.e. whether Claude
 * is worth asking at all.
 *
 * A row the queue asks for something (a parentless row) is judged by the
 * queue's own policy, `detailGaps` — so a base game missing only its upper
 * player count is not worth a paid call, exactly as the queue already decides.
 * ⚠️ A row the queue asks NOTHING of (a child, reached only by a person
 * pressing the button on its page) would always read "no gaps", so for those
 * the test is every field this kind may hold that is still blank — otherwise
 * a donor answer of one field would silently stop a lookup the person asked
 * for. That keeps the child case exactly as it was before the donor existed.
 */
function stillWanted(item: Item, patched: Item): string[] {
  if (detailGaps(item).length > 0) return detailGaps(patched);
  return fillableFieldsFor(patched.kind, patched.gameSystem, patched.publisher).filter((f) =>
    isBlankDetail(patched[f]),
  );
}

/**
 * The run row as the browser sees it: money and outcome, no plumbing.
 *
 * `estimatedCents` is computed here rather than in the page, because what a
 * model costs is not something a browser should hold an opinion about — and
 * because the queue's running total has to keep meaning the same thing after a
 * reload, when the numbers come from the database rather than from the response
 * that produced them.
 */
export function toDetailsRun(run: ResearchRun): DetailsRun {
  const input = run.inputTokens ?? 0;
  const output = run.outputTokens ?? 0;

  // Deduplicated and in the order the fields are reported, so a run that filled
  // both player counts says "players" once rather than twice, and two runs that
  // filled the same things read identically.
  const filledKeys = Object.keys(run.result?.filled ?? {});
  const labels: string[] = [];
  for (const field of FILL_FIELDS) {
    if (!filledKeys.includes(field)) continue;
    const label = FILLED_FIELD_LABEL[field] ?? field;
    if (!labels.includes(label)) labels.push(label);
  }

  return {
    id: run.id,
    itemId: run.itemId,
    status: run.status,
    errorMessage: run.errorMessage,
    inputTokens: run.inputTokens,
    outputTokens: run.outputTokens,
    estimatedCents: estimateCents(input, output),
    filled: labels,
    detail: run.result?.detail ?? null,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
  };
}

/**
 * Claim this item for a lookup, or report the one already running.
 *
 * The queue page polls, and an unguarded route would let a poll that lands
 * mid-lookup start a second Claude call for the same game — money spent twice
 * for one answer. Anything that has gone quiet is swept to `error` first, so a
 * killed invocation costs one retry rather than blocking the item forever;
 * after that sweep, a run still reported as active really is one.
 */
export async function claimDetailsRun(
  db: D1Database,
  itemId: number,
  triggeredBy: number | null,
): Promise<{ run: ResearchRun; alreadyRunning: boolean }> {
  await closeStaleDetailsRuns(db);

  const existing = await activeDetailsRun(db, itemId);
  if (existing) return { run: existing, alreadyRunning: true };

  // Stamped before the call, not after: the record is of what the lookup had
  // to work from. An item edited while a run was in flight would otherwise be
  // stamped with the new value and never re-asked about it.
  const inputs = await detailsRunInputs(db, itemId);

  const run = await createRun(db, {
    itemId,
    tier: 'details',
    model: RESEARCH_MODEL,
    // Matches the `effort: 'low'` the enrichment call actually asks for. These
    // are dull, well-agreed facts; the money in this app belongs in the tiered
    // research pass, not in filling a year in.
    effort: 'low',
    triggeredBy,
    ...(inputs ? { inputs } : {}),
  });
  return { run, alreadyRunning: false };
}

/**
 * Do the lookup, write the outcome down, and hand back the finished row.
 * Never throws.
 *
 * The same promise is awaited by the route *and* registered with `waitUntil`,
 * so it must survive having no listener: an exception escaping here would leave
 * the run at `running` forever with no error recorded — the exact shape of
 * failure that made a stalled shelf indistinguishable from a working one.
 * Everything is funnelled into `finishRun`, whose row is the return value, so
 * the caller reports what the database says rather than what it hoped.
 *
 * "That game could not be identified" is **not** an error. It is an answer, and
 * a run that reaches it is `done` with a sentence explaining itself; treating it
 * as a failure would offer a retry that is guaranteed to cost the same money and
 * return the same nothing.
 */
export async function runDetailsLookup(
  env: Env,
  runId: number,
  itemId: number,
  deps: DetailsLookupDeps = {},
): Promise<ResearchRun | null> {
  const enrich = deps.enrich ?? enrichItem;
  // Values the donor gave that have NOT been written yet. The error path below
  // writes them, so a Claude failure never throws away a free answer; it is
  // emptied the moment they are written, so nothing writes them twice.
  let unwrittenDonorPatch: Record<string, string | number> = {};
  try {
    const item = await getItem(env.DB, itemId);
    if (!item) {
      return await finishRun(env.DB, runId, {
        status: 'error',
        errorMessage: 'That game was deleted while the lookup was running.',
      });
    }

    // What this row was asked for, decided by the one policy that decides it.
    // Recorded so the queue can exclude *these fields* next time rather than
    // the whole item — a run that found a publisher and no playing time must
    // not put the row back to be asked for the publisher it already has.
    const asked = detailGaps(item);

    // The sibling catalog first — free, and a household's own recorded fact.
    // `null` = not configured / no BGG id: no request was made at all.
    const donor = await askDonor(env, item.bggId, deps.fetch);
    const donorPatch = donor?.ok && donor.matched ? fieldsToFill(item, donor.found) : {};
    const donorHost = donor?.ok ? donor.host : '';
    const fromDonor = Object.keys(donorPatch).length > 0;
    unwrittenDonorPatch = donorPatch;
    const patched = { ...item, ...donorPatch } as Item;

    if (fromDonor && stillWanted(item, patched).length === 0) {
      // Every gap answered for free. No Claude call, no tokens.
      unwrittenDonorPatch = {};
      await updateItem(env.DB, itemId, donorPatch);
      return await finishRun(env.DB, runId, {
        status: 'done',
        inputTokens: 0,
        outputTokens: 0,
        unfilled: asked.filter((field) => !(field in donorPatch)),
        result: { filled: donorPatch, detail: `Filled free from ${donorHost}.` },
      });
    }

    const { fields, usage } = await enrich(env.ANTHROPIC_API_KEY, {
      name: item.name,
      yearPublished: item.yearPublished,
      bggId: item.bggId,
      publisher: item.publisher,
    });

    if (fields.notFound) {
      // The model could not identify it; whatever the donor gave still lands.
      if (fromDonor) {
        unwrittenDonorPatch = {};
        await updateItem(env.DB, itemId, donorPatch);
      }
      const note = fields.note ?? 'That game could not be identified confidently.';
      return await finishRun(env.DB, runId, {
        status: 'done',
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        unfilled: asked.filter((field) => !(field in donorPatch)),
        result: {
          filled: donorPatch,
          detail: fromDonor ? `Part filled free from ${donorHost}. ${note}` : note,
        },
      });
    }

    // Gaps only, and only fields this kind of row can have. Anything already
    // recorded is left alone, because a value someone typed is better evidence
    // than one a model found; anything impossible is dropped whatever the model
    // returned, because the model is asked the same six questions about a dice
    // tray as about a game. `fillableFieldsFor` in `packages/core/src/details.ts`
    // is the one place that decides. ⚠️ Applied to the DONOR-PATCHED row, so a
    // value the sibling catalog gave is never overwritten by a model's.
    const patch = { ...donorPatch, ...fieldsToFill(patched, fields) };
    // Cleared BEFORE the write on every path: a write that fails is not
    // retried by the error path below (a retry is +3 subrequests the sweep's
    // budget does not hold).
    unwrittenDonorPatch = {};
    if (Object.keys(patch).length > 0) await updateItem(env.DB, itemId, patch);

    return await finishRun(env.DB, runId, {
      status: 'done',
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      unfilled: asked.filter((field) => !(field in patch)),
      result: {
        filled: patch,
        detail: fromDonor
          ? `Part filled free from ${donorHost}; the rest from a paid lookup.`
          : Object.keys(patch).length > 0
            ? null
            : 'Nothing new found.',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // The paid half failed; the free half is still a good answer. Best effort:
    // a failure here must not stop the run being recorded as an error.
    if (Object.keys(unwrittenDonorPatch).length > 0) {
      const toWrite = unwrittenDonorPatch;
      unwrittenDonorPatch = {};
      await updateItem(env.DB, itemId, toWrite).catch(() => null);
    }
    return await finishRun(env.DB, runId, { status: 'error', errorMessage: message }).catch(
      () => {
        // The database is the only place left to report to. If that is gone too
        // there is nothing useful to do but stop.
        return null;
      },
    );
  }
}
