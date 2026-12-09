/**
 * `routes/donor.ts` — the sibling-instance details donor.
 *
 * The properties worth pinning are the ones whose failure is silent:
 *
 * - 🔴 the gate answers 404 — not 401, not 200 — with the token unset and with
 *   a wrong one, so the door is never open and never advertised;
 * - 🔴 the answer carries detail-field values ONLY — nothing about the row's
 *   id, name, designers, weight, cover, or anything a copy/owner table holds;
 * - 🔴 the route is mounted between the rate limiter and `requireAuth`. Behind
 *   the blanket every sibling ask would 401 and fall through to Claude for
 *   ever, and nothing would go red.
 *
 * NOT proved here: a real Worker-to-Worker fetch between the two custom
 * domains, or the paired secret being set on both instances.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { Hono } from 'hono';
import { FILL_FIELDS } from '@bgc/core';
import type { AppBindings, Env } from '../env.js';
import { donorDetailsFor, donorRoutes } from './donor.js';

const TOKEN = 'test-donor-token-not-real';

/** One stored row, with plenty of columns the donor must NOT hand out. */
const CATAN_ROW = {
  id: 77,
  bgg_id: 13,
  kind: 'base',
  parent_item_id: null,
  root_game_id: 77,
  name: 'Catan',
  sort_name: 'catan',
  year_published: 1995,
  publisher: 'KOSMOS',
  publisher_url: 'https://www.kosmos.de',
  designers: 'Klaus Teuber',
  min_players: 3,
  max_players: 4,
  playtime_min: 90,
  weight: 2.3,
  thumbnail_url: 'https://gamecovers.heygabi.ai/x.jpg',
  description: '   ',
  created_at: '2026-01-01',
  updated_at: '2026-01-02',
};

function stubDb(row: Record<string, unknown> | null) {
  const sqlSeen: string[] = [];
  const bindsSeen: unknown[][] = [];
  const db = {
    prepare(sql: string) {
      sqlSeen.push(sql);
      const stmt = {
        bind(...args: unknown[]) {
          bindsSeen.push(args);
          return stmt;
        },
        async first() {
          return /FROM item WHERE bgg_id = \?/.test(sql) && bindsSeen.at(-1)?.[0] === row?.bgg_id
            ? row
            : null;
        },
        async run() {
          throw new Error('the donor route must never write');
        },
        async all() {
          return { results: [] };
        },
      };
      return stmt;
    },
  };
  return { db: db as unknown as D1Database, sqlSeen, bindsSeen };
}

function app() {
  const a = new Hono<AppBindings>();
  a.route('/api/donor', donorRoutes);
  return a;
}

function envWith(token: string | undefined, row: Record<string, unknown> | null = CATAN_ROW) {
  const { db, sqlSeen } = stubDb(row);
  return { env: { DB: db, DONOR_TOKEN: token } as unknown as Env, sqlSeen };
}

describe('the donor gate', () => {
  it('🔴 DONOR_TOKEN unset → 404, even with a header, and the database is not touched', async () => {
    const { env, sqlSeen } = envWith(undefined);
    const res = await app().request(
      '/api/donor/details?bggId=13',
      { headers: { 'X-Donor-Token': TOKEN } },
      env,
    );
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'not_found', path: '/api/donor/details' });
    assert.deepEqual(sqlSeen, []);
  });

  it('🔴 a wrong token → 404, the same body as no route at all', async () => {
    const { env, sqlSeen } = envWith(TOKEN);
    const res = await app().request(
      '/api/donor/details?bggId=13',
      { headers: { 'X-Donor-Token': `${TOKEN}x` } },
      env,
    );
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'not_found', path: '/api/donor/details' });
    assert.deepEqual(sqlSeen, []);
  });

  it('no header → 404', async () => {
    const { env } = envWith(TOKEN);
    const res = await app().request('/api/donor/details?bggId=13', {}, env);
    assert.equal(res.status, 404);
  });

  it('the gate runs before parameter checks — a bad bggId without the token is still 404', async () => {
    const { env } = envWith(TOKEN);
    const res = await app().request('/api/donor/details?bggId=nope', {}, env);
    assert.equal(res.status, 404);
  });
});

describe('the donor answer', () => {
  const ask = (env: Env, q: string) =>
    app().request(`/api/donor/details?${q}`, { headers: { 'X-Donor-Token': TOKEN } }, env);

  it('200 matched: the filled detail fields, and nothing else', async () => {
    const { env } = envWith(TOKEN);
    const res = await ask(env, 'bggId=13');
    assert.equal(res.status, 200);
    const body = (await res.json()) as { matched: boolean; details: Record<string, unknown> };
    assert.deepEqual(Object.keys(body).sort(), ['details', 'matched']);
    assert.equal(body.matched, true);
    assert.deepEqual(body.details, {
      publisher: 'KOSMOS',
      publisherUrl: 'https://www.kosmos.de',
      yearPublished: 1995,
      minPlayers: 3,
      maxPlayers: 4,
      playtimeMin: 90,
      // description is blank on the row, so it is not offered at all
    });
  });

  it('🔴 never exposes a non-detail column — id, name, designers, weight, cover, dates', async () => {
    const { env } = envWith(TOKEN);
    const text = await (await ask(env, 'bggId=13')).text();
    for (const leak of ['Catan', 'Klaus Teuber', '2.3', 'gamecovers', '"77"', ':77', '2026-01']) {
      assert.ok(!text.includes(leak), `the donor reply leaked ${leak}: ${text}`);
    }
    const body = JSON.parse(text) as { details: Record<string, unknown> };
    for (const key of Object.keys(body.details)) {
      assert.ok((FILL_FIELDS as readonly string[]).includes(key), `${key} is not a detail field`);
    }
  });

  it('200 unmatched: a bggId this catalog does not hold', async () => {
    const { env } = envWith(TOKEN);
    const res = await ask(env, 'bggId=99999');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { matched: false, details: {} });
  });

  it('a missing or malformed bggId with the right token is a named 400, not a guess', async () => {
    const { env } = envWith(TOKEN);
    for (const q of ['', 'bggId=', 'bggId=abc', 'bggId=-4', 'bggId=0', 'name=Catan']) {
      const res = await ask(env, q);
      assert.equal(res.status, 400, `expected 400 for "${q}"`);
    }
  });

  it('donorDetailsFor is default-deny: only FILL_FIELDS, only non-blank', () => {
    const details = donorDetailsFor({
      publisher: ' ',
      publisherUrl: null,
      yearPublished: 2001,
      minPlayers: null,
      maxPlayers: null,
      playtimeMin: 30,
      description: 'A game.',
      // extra keys on a real row must not travel
      ...({ name: 'Secret', designers: 'X' } as object),
    } as never);
    assert.deepEqual(details, { yearPublished: 2001, playtimeMin: 30, description: 'A game.' });
  });
});

describe('🔴 the mount order in index.ts', () => {
  const src = readFileSync(fileURLToPath(new URL('../index.ts', import.meta.url).href), 'utf8');

  it('donor is mounted AFTER the rate limiter and BEFORE requireAuth', () => {
    const rate = src.indexOf("app.use('/api/*', rateLimit())");
    const donor = src.indexOf("app.route('/api/donor', donorRoutes)");
    const auth = src.indexOf("app.use('/api/*', requireAuth())");
    assert.ok(rate !== -1 && donor !== -1 && auth !== -1, 'a mount line moved or was renamed');
    assert.ok(rate < donor, 'the donor route must sit behind the per-IP rate limiter');
    assert.ok(
      donor < auth,
      'the donor route must be mounted BEFORE requireAuth — behind it every sibling ask 401s ' +
        'and silently falls through to Claude',
    );
  });
});
