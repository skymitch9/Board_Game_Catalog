/**
 * `runDetailsLookup` asks the sibling catalog BEFORE Claude (owner order
 * 2026-12-08: *"attempts to fill details from the local library first before
 * pulling on any apis or worse claude"*).
 *
 * The Claude call and the fetch are injected (`deps`), and D1 is an in-memory
 * stub that understands exactly the four statements a lookup makes — read the
 * item, update it, read it back, finish the run. No network, no model.
 *
 * What is pinned:
 * - donor answers every gap → Claude is NOT called, zero tokens, the source named;
 * - donor answers some → Claude is called, donor values win where both answer;
 * - donor down / timeout / 404 / garbled → the Claude path, unchanged;
 * - no DONOR_URL (or no token, or no BGG id) → no fetch at all;
 * - one `updateItem` per run on every path, and the run stays inside the
 *   subrequest budget `details-sweep.ts` counts.
 *
 * NOT proved: a real fetch between the two live Workers, or `AbortSignal.timeout`
 * firing in the Workers runtime (the timeout is simulated by a rejected fetch).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { EnrichedFields, EnrichResult } from '@bgc/research';
import type { Env } from '../env.js';
import { SUBREQUESTS_PER_ITEM } from './details-sweep.js';
import { askDonor, donorFindings, runDetailsLookup, type DetailsLookupDeps } from './details-run.js';

const CLAIM_SUBREQUESTS = 4; // claimDetailsRun's share, counted in details-sweep.ts

type Row = Record<string, unknown>;

function baseRow(over: Row = {}): Row {
  return {
    id: 5,
    bgg_id: 13,
    kind: 'base',
    parent_item_id: null,
    root_game_id: 5,
    pending_parent_name: null,
    name: 'Catan',
    sort_name: 'catan',
    year_published: null,
    publisher: null,
    publisher_url: null,
    source_url: null,
    game_system: null,
    series: null,
    designers: null,
    min_players: null,
    max_players: null,
    playtime_min: null,
    weight: null,
    thumbnail_url: null,
    description: null,
    created_at: '2026-01-01',
    updated_at: '2026-01-01',
    ...over,
  };
}

/** In-memory D1 for exactly the statements a details lookup makes. */
function stubDb(row: Row) {
  const state = { row: { ...row }, d1Calls: 0, updates: [] as Record<string, unknown>[], run: null as Row | null };
  const db = {
    prepare(sql: string) {
      let binds: unknown[] = [];
      const stmt = {
        bind(...args: unknown[]) {
          binds = args;
          return stmt;
        },
        async first() {
          state.d1Calls += 1;
          if (/FROM item WHERE id = \?/.test(sql)) return binds[0] === state.row.id ? { ...state.row } : null;
          if (/UPDATE research_run/.test(sql)) {
            const done = /status = 'done'/.test(sql);
            state.run = {
              id: binds[0],
              item_id: state.row.id,
              tier: 'details',
              model: 'm',
              effort: 'low',
              status: done ? 'done' : 'error',
              error_message: done ? null : binds[1],
              input_tokens: done ? binds[1] : null,
              output_tokens: done ? binds[2] : null,
              result_json: done ? binds[3] : null,
              triggered_by: null,
              started_at: 's',
              finished_at: 'f',
              created_at: 'c',
              input_owned: null,
              input_bgg_id: null,
              input_name: null,
              input_year: null,
              unfilled: done ? binds[4] : null,
            };
            return state.run;
          }
          throw new Error(`unexpected first(): ${sql}`);
        },
        async run() {
          state.d1Calls += 1;
          const m = /^UPDATE item SET (.*) WHERE id = \?$/s.exec(sql.trim());
          if (!m) throw new Error(`unexpected run(): ${sql}`);
          const patch: Record<string, unknown> = {};
          let i = 0;
          for (const part of m[1]!.split(', ')) {
            const [col, rhs] = part.split(' = ');
            if (rhs === '?') patch[col!] = binds[i++];
          }
          state.updates.push(patch);
          Object.assign(state.row, patch);
          return { meta: { changes: 1 } };
        },
        async all() {
          throw new Error(`unexpected all(): ${sql}`);
        },
      };
      return stmt;
    },
  };
  return { db: db as unknown as D1Database, state };
}

const NOTHING: EnrichedFields = {
  publisher: null,
  publisherUrl: null,
  yearPublished: null,
  minPlayers: null,
  maxPlayers: null,
  playtimeMin: null,
  description: null,
  sourceUrl: null,
  notFound: false,
  note: null,
};

function claude(fields: Partial<EnrichedFields> | Error) {
  const calls: unknown[] = [];
  const enrich = (async (_key: string | undefined, input: unknown): Promise<EnrichResult> => {
    calls.push(input);
    if (fields instanceof Error) throw fields;
    return { fields: { ...NOTHING, ...fields }, usage: { inputTokens: 1000, outputTokens: 200 } } as EnrichResult;
  }) as NonNullable<DetailsLookupDeps['enrich']>;
  return { enrich, calls };
}

function donor(reply: unknown | Error, status = 200) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetch = async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (reply instanceof Error) throw reply;
    return new Response(JSON.stringify(reply), { status });
  };
  return { fetch, calls };
}

const DONOR_ENV = { DONOR_URL: 'https://bamie-games.heygabi.ai', DONOR_TOKEN: 'shared-not-real' };

function envFor(db: D1Database, extra: Partial<Env> = DONOR_ENV): Env {
  return { DB: db, ANTHROPIC_API_KEY: 'not-real', ...extra } as unknown as Env;
}

const FULL = {
  publisher: 'KOSMOS',
  publisherUrl: 'https://www.kosmos.de',
  yearPublished: 1995,
  minPlayers: 3,
  maxPlayers: 4,
  playtimeMin: 90,
  description: 'Settlers trade and build on an island.',
};

/** D1 calls + fetches + the Claude stream (counted as its worst case, 2). */
function spent(state: { d1Calls: number }, fetches: number, claudeCalls: number) {
  return state.d1Calls + fetches + claudeCalls * 2;
}

describe('donor first, Claude second', () => {
  it('🔴 the donor answers every gap → Claude is NOT called, zero tokens, source named', async () => {
    const { db, state } = stubDb(baseRow());
    const c = claude({ publisher: 'WRONG' });
    const d = donor({ matched: true, details: FULL });
    const run = await runDetailsLookup(envFor(db), 9, 5, { enrich: c.enrich, fetch: d.fetch });

    assert.equal(c.calls.length, 0, 'Claude must not be called when the donor answered everything');
    assert.equal(d.calls.length, 1);
    assert.equal(d.calls[0]!.url, 'https://bamie-games.heygabi.ai/api/donor/details?bggId=13');
    assert.equal(
      (d.calls[0]!.init?.headers as Record<string, string>)['X-Donor-Token'],
      'shared-not-real',
    );
    assert.ok(d.calls[0]!.init?.signal, 'the donor ask must carry a timeout signal');
    assert.equal(run?.status, 'done');
    assert.equal(run?.inputTokens, 0);
    assert.equal(run?.outputTokens, 0);
    assert.equal(run?.result?.detail, 'Filled free from bamie-games.heygabi.ai.');
    assert.equal(state.updates.length, 1, 'one updateItem');
    assert.equal(state.row.publisher, 'KOSMOS');
    assert.equal(state.row.max_players, 4);
    assert.equal(run?.unfilled.length, 0);
    assert.ok(spent(state, d.calls.length, c.calls.length) <= SUBREQUESTS_PER_ITEM - CLAIM_SUBREQUESTS);
  });

  it('the donor answers some → Claude is called for the rest, and the donor wins where both answer', async () => {
    const { db, state } = stubDb(baseRow());
    const c = claude({ publisher: 'Model Publisher', description: 'From the model.', playtimeMin: 60 });
    const d = donor({ matched: true, details: { publisher: 'KOSMOS', yearPublished: 1995 } });
    const run = await runDetailsLookup(envFor(db), 9, 5, { enrich: c.enrich, fetch: d.fetch });

    assert.equal(c.calls.length, 1);
    assert.equal(run?.status, 'done');
    assert.equal(run?.inputTokens, 1000);
    assert.equal(state.updates.length, 1, 'donor and Claude values merged into ONE updateItem');
    assert.equal(state.row.publisher, 'KOSMOS', 'a donor value is never overwritten by the model');
    assert.equal(state.row.year_published, 1995);
    assert.equal(state.row.description, 'From the model.');
    assert.equal(state.row.playtime_min, 60);
    assert.match(String(run?.result?.detail), /Part filled free from bamie-games\.heygabi\.ai/);
    assert.ok(spent(state, d.calls.length, c.calls.length) <= SUBREQUESTS_PER_ITEM - CLAIM_SUBREQUESTS);
  });

  it('never overwrites a value the row already holds', async () => {
    const { db, state } = stubDb(baseRow({ publisher: 'Typed By Hand' }));
    const c = claude({});
    const d = donor({ matched: true, details: FULL });
    await runDetailsLookup(envFor(db), 9, 5, { enrich: c.enrich, fetch: d.fetch });
    assert.equal(state.row.publisher, 'Typed By Hand');
    assert.equal(c.calls.length, 0);
  });

  it('Claude fails after a partial donor answer → the donor values still land, the run is an error', async () => {
    const { db, state } = stubDb(baseRow());
    const c = claude(new Error('model outage'));
    const d = donor({ matched: true, details: { publisher: 'KOSMOS' } });
    const run = await runDetailsLookup(envFor(db), 9, 5, { enrich: c.enrich, fetch: d.fetch });
    assert.equal(run?.status, 'error');
    assert.equal(run?.errorMessage, 'model outage');
    assert.equal(state.updates.length, 1);
    assert.equal(state.row.publisher, 'KOSMOS');
  });

  it('Claude "not found" after a partial donor answer → the donor values land and are reported', async () => {
    const { db, state } = stubDb(baseRow());
    const c = claude({ notFound: true, note: 'Could not identify.' });
    const d = donor({ matched: true, details: { publisher: 'KOSMOS' } });
    const run = await runDetailsLookup(envFor(db), 9, 5, { enrich: c.enrich, fetch: d.fetch });
    assert.equal(run?.status, 'done');
    assert.deepEqual(run?.result?.filled, { publisher: 'KOSMOS' });
    assert.ok(!run?.unfilled.includes('publisher'));
    assert.ok(run?.unfilled.includes('description'));
    assert.equal(state.row.publisher, 'KOSMOS');
  });

  it('⚠️ a child row the donor answers one field of still gets its Claude lookup', async () => {
    // detailGaps() is [] for any row with a parent, so a naive "no gaps left"
    // test would skip Claude on every child a person pressed the button for.
    const { db } = stubDb(baseRow({ kind: 'expansion', parent_item_id: 1, root_game_id: 1 }));
    const c = claude({ description: 'An expansion.' });
    const d = donor({ matched: true, details: { yearPublished: 2003 } });
    await runDetailsLookup(envFor(db), 9, 5, { enrich: c.enrich, fetch: d.fetch });
    assert.equal(c.calls.length, 1);
  });

  it('a child row the donor answers NOTHING for still gets its Claude lookup', async () => {
    const { db } = stubDb(baseRow({ kind: 'expansion', parent_item_id: 1, root_game_id: 1 }));
    const c = claude({});
    const d = donor({ matched: false, details: {} });
    await runDetailsLookup(envFor(db), 9, 5, { enrich: c.enrich, fetch: d.fetch });
    assert.equal(c.calls.length, 1);
  });
});

describe('donor failure → the Claude path, unchanged', () => {
  const cases: [string, () => ReturnType<typeof donor>][] = [
    ['network error', () => donor(new Error('connection refused'))],
    ['timeout (the AbortSignal firing)', () => donor(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))],
    ['404 (token mismatch)', () => donor({ error: 'not_found' }, 404)],
    ['500', () => donor({ error: 'internal' }, 500)],
    ['garbled body', () => donor({ hello: 'world' })],
    ['reachable, unmatched', () => donor({ matched: false, details: {} })],
  ];
  for (const [label, make] of cases) {
    it(`${label}: Claude is called and its values are written as before`, async () => {
      const { db, state } = stubDb(baseRow());
      const c = claude({ publisher: 'KOSMOS', yearPublished: 1995 });
      const d = make();
      const run = await runDetailsLookup(envFor(db), 9, 5, { enrich: c.enrich, fetch: d.fetch });
      assert.equal(d.calls.length, 1);
      assert.equal(c.calls.length, 1);
      assert.equal(run?.status, 'done');
      assert.equal(run?.result?.detail, null, 'the pre-donor detail sentence, unchanged');
      assert.deepEqual(run?.result?.filled, { publisher: 'KOSMOS', yearPublished: 1995 });
      assert.equal(state.updates.length, 1);
    });
  }
});

describe('no donor configured → no fetch at all', () => {
  for (const [label, extra, row] of [
    ['no DONOR_URL', { DONOR_TOKEN: 'x' }, baseRow()],
    ['no DONOR_TOKEN', { DONOR_URL: 'https://bamie-games.heygabi.ai' }, baseRow()],
    ['no BGG id on the item', DONOR_ENV, baseRow({ bgg_id: null })],
  ] as const) {
    it(`${label}: zero fetches, Claude as today`, async () => {
      const { db, state } = stubDb(row);
      const c = claude({ publisher: 'KOSMOS' });
      const d = donor({ matched: true, details: FULL });
      const run = await runDetailsLookup(envFor(db, extra), 9, 5, { enrich: c.enrich, fetch: d.fetch });
      assert.equal(d.calls.length, 0);
      assert.equal(c.calls.length, 1);
      assert.equal(state.row.publisher, 'KOSMOS');
      assert.equal(run?.status, 'done');
    });
  }
});

describe('askDonor / donorFindings', () => {
  it('never throws, even on a malformed DONOR_URL', async () => {
    const d = donor({ matched: true, details: {} });
    const r = await askDonor({ DONOR_URL: 'not a url', DONOR_TOKEN: 't' }, 13, d.fetch);
    assert.equal(r?.ok, false);
    assert.equal(d.calls.length, 0);
  });

  it('🔴 type-checks every donated value — wrong types are dropped, not written', () => {
    const f = donorFindings({
      publisher: 42,
      publisherUrl: 'javascript:alert(1)',
      yearPublished: '1995',
      minPlayers: 2.5,
      maxPlayers: -1,
      playtimeMin: 45,
      description: 'x'.repeat(6000),
      name: 'not a detail',
    });
    assert.equal(f.publisher, null);
    assert.equal(f.publisherUrl, null);
    assert.equal(f.yearPublished, null);
    assert.equal(f.minPlayers, null);
    assert.equal(f.maxPlayers, null);
    assert.equal(f.playtimeMin, 45);
    assert.equal(f.description, null);
    assert.ok(!('name' in f));
  });

  it('non-object details read as nothing', () => {
    assert.equal(donorFindings(null).publisher, null);
    assert.equal(donorFindings('KOSMOS').publisher, null);
  });
});
